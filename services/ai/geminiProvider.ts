import { GoogleGenAI, Type } from "@google/genai";
import { AIService, GenerateContentOptions } from "./types";
import { creditContext, creditOperation, creditsEnabled } from "../creditStore";
import { modelRatesFromJson, priceGeminiUsage } from "../creditPolicy";
import { recordAiTokenUsage } from "../usageService";
import { countWithKeyRotation, tokenCountParts } from "./tokenCounter";

// Module-level (not per-instance) so the "which key is currently good" state
// survives across requests - server.ts calls getAIService() fresh on every
// route, which would otherwise create a brand-new GeminiProvider (and lose
// this state) on every single call.
let cachedApiKeys: string[] | null = null;
let currentKeyIndex = 0;
const clientCache = new Map<string, GoogleGenAI>();
const GEMINI_ATTEMPT_TIMEOUT_MS = 25_000;
const GEMINI_TOTAL_TIMEOUT_MS = 95_000;

function aiTimeoutError(): Error & { status: number; code: string } {
  return Object.assign(new Error("AI 응답 시간이 초과되었습니다."), { status: 504, code: "AI_TIMEOUT" });
}

function getApiKeys(): string[] {
  if (cachedApiKeys) return cachedApiKeys;

  // GEMINI_API_KEYS (plural) holds a list of keys to rotate through when one
  // runs out of quota - e.g. several free-tier keys from different Google
  // accounts. Splits on commas, newlines, or any run of whitespace, since
  // it's easy to paste keys one-per-line into a dashboard's env var editor
  // instead of comma-separating them. Falls back to the single
  // GEMINI_API_KEY for backward compatibility.
  const multi = process.env.GEMINI_API_KEYS;
  if (multi && multi.trim()) {
    cachedApiKeys = multi.split(/[,\s]+/).map((k) => k.trim()).filter(Boolean);
    const malformed = cachedApiKeys.filter((k) => !/^AIza[A-Za-z0-9_-]{10,}$/.test(k));
    console.log(`[Gemini] Parsed ${cachedApiKeys.length} key(s) from GEMINI_API_KEYS.`);
    if (malformed.length > 0) {
      console.warn(`[Gemini] ${malformed.length} parsed key(s) don't look like a valid Gemini API key format (expected to start with "AIza"). Check GEMINI_API_KEYS for stray characters or a bad separator.`);
    }
  } else if (process.env.GEMINI_API_KEY) {
    cachedApiKeys = [process.env.GEMINI_API_KEY];
  } else {
    cachedApiKeys = [];
  }
  return cachedApiKeys;
}

function isQuotaError(error: any): boolean {
  const errorMsg = String(error?.message || error);
  return (
    errorMsg.includes('"code":429') ||
    errorMsg.includes("RESOURCE_EXHAUSTED") ||
    errorMsg.includes("Quota exceeded") ||
    error?.status === 429 ||
    error?.statusCode === 429
  );
}

// A key that's invalid, disabled, or unauthorized fails the exact same way on
// every model - no point cycling through the rest of modelsToTry with it. This
// is also what should trigger rotating to the NEXT key, same as quota
// exhaustion, since a single bad key at the front of GEMINI_API_KEYS
// shouldn't block otherwise-working keys later in the list.
function isKeyError(error: any): boolean {
  const errorMsg = String(error?.message || error);
  return (
    errorMsg.includes('"code":401') ||
    errorMsg.includes('"code":403') ||
    errorMsg.includes("UNAUTHENTICATED") ||
    errorMsg.includes("PERMISSION_DENIED") ||
    errorMsg.includes("API_KEY_INVALID") ||
    error?.status === 401 ||
    error?.status === 403 ||
    error?.statusCode === 401 ||
    error?.statusCode === 403
  );
}

function shouldTryNextKey(error: any): boolean {
  return isQuotaError(error) || isKeyError(error);
}

function isTemporaryServiceError(error: any): boolean {
  const status = error?.status ?? error?.statusCode;
  const message = String(error?.message || error);
  return status === 503 || message.includes('"code":503') || message.includes('"status":"UNAVAILABLE"');
}

export class GeminiProvider implements AIService {
  private getClient(apiKey: string): GoogleGenAI {
    let client = clientCache.get(apiKey);
    if (!client) {
      client = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            "User-Agent": "aistudio-build",
          },
        },
      });
      clientCache.set(apiKey, client);
    }
    return client;
  }

  // Helper to convert simple schema declarations to GoogleGenAI SDK's structure
  private convertSchema(schema: any): any {
    if (!schema) return undefined;

    // GoogleGenAI SDK uses Type enum or lowercase string values
    const mapType = (t: string) => {
      switch (t.toUpperCase()) {
        case "OBJECT": return Type.OBJECT;
        case "ARRAY": return Type.ARRAY;
        case "STRING": return Type.STRING;
        case "INTEGER": return Type.INTEGER;
        case "NUMBER": return Type.NUMBER;
        case "BOOLEAN": return Type.BOOLEAN;
        default: return Type.STRING;
      }
    };

    const result: any = {
      type: mapType(schema.type),
      description: schema.description,
    };
    if(schema.nullable === true) result.nullable=true;

    if (schema.properties) {
      result.properties = {};
      for (const [key, value] of Object.entries(schema.properties)) {
        result.properties[key] = this.convertSchema(value);
      }
    }

    if (schema.items) {
      result.items = this.convertSchema(schema.items);
    }

    if (schema.required) {
      result.required = schema.required;
    }

    return result;
  }

  // Tries each candidate model in order, using the given API key. Throws a
  // tagged KEY_UNUSABLE error on auth errors. A model-specific quota error
  // tries the next model before rotating to another API key.
  private async generateWithKey(
    apiKey: string,
    modelsToTry: string[],
    contents: any[],
    config: any,
    prompt: string,
    hasImage: boolean,
    signal: AbortSignal,
    attemptTimeoutMs: number,
    costContext?: GenerateContentOptions["costContext"],
    onUsage?: (usage: any) => Promise<void>
  ): Promise<string> {
    const ai = this.getClient(apiKey);
    let lastError: any = null;

    for (const modelName of modelsToTry) {
      if (signal.aborted) throw aiTimeoutError();
      // Gemini occasionally returns 503 while processing a video. Retry that
      // temporary service failure once with the same model and key, within
      // the request deadline. Other failures still follow the existing key
      // rotation/error path.
      for (let serviceAttempt = 0; serviceAttempt < 2; serviceAttempt++) {
        try {
          console.info(`Attempting Gemini generation with model: ${modelName}`);
          const response = await ai.models.generateContent({
            model: modelName,
            contents: contents.length === 1 && !hasImage ? prompt : { parts: contents },
            config: {
              ...config,
              abortSignal: signal,
              httpOptions: { timeout: attemptTimeoutMs, retryOptions: { attempts: 1 } },
            },
          });

          if (response && response.text) {
            if (onUsage) {
              try {await onUsage(response.usageMetadata);}
              catch {throw new Error('CREDIT_SETTLEMENT_FAILED');}
            }
            console.info(`Successfully generated content with model: ${modelName}`);
            if (costContext && response.usageMetadata) {
              void recordAiTokenUsage(costContext.uid, costContext.feature, modelName, response.usageMetadata)
                .catch((usageError) => console.error("[Gemini] Could not record token usage:", usageError));
            }
            return response.text;
          }
          throw new Error("AI returned an empty response");
        } catch (error: any) {
          if (signal.aborted) throw aiTimeoutError();
          console.warn(`Gemini generation with ${modelName} failed:`, error.message || error);
          lastError = error;

          if (serviceAttempt === 0 && isTemporaryServiceError(error)) {
            console.warn(`[Gemini] Temporary 503 from ${modelName}; retrying once.`);
            continue;
          }

          if (isQuotaError(error)) {
            console.warn(`[Gemini] Quota exhausted for ${modelName}; trying the next model if available.`);
            break;
          }

          if (isKeyError(error)) {
            console.error(`[BACKEND] Detected auth/key error with ${modelName}. Trying the next key.`);
            const keyError = new Error("KEY_UNUSABLE");
            (keyError as any).status = error?.status || 401;
            (keyError as any).originalMessage = error.message || String(error);
            throw keyError;
          }
          // Empty output and other client/model errors should not trigger a
          // second paid request with the same input.
          throw error;
        }
      }
    }

    throw lastError || new Error("All Gemini models failed to generate content.");
  }

  async generateContent(options: GenerateContentOptions): Promise<string> {
    const context=creditContext.getStore();
    if (!creditsEnabled() || !context) return this.generateUnmetered(options);
    const model=process.env.CREDIT_GEMINI_MODEL;
    if (!model) throw Error("Credit model not configured");
    const rates=modelRatesFromJson(process.env.CREDIT_MODEL_RATES_JSON || "",model);
    const parts=tokenCountParts(options);
    const countSignal=AbortSignal.timeout(20_000);
    const counted=await countWithKeyRotation(getApiKeys(),currentKeyIndex,
      key=>this.getClient(key).models.countTokens({model,contents:[{role:'user',parts}],config:{abortSignal:countSignal}}),
      error=>!countSignal.aborted && shouldTryNextKey(error));
    currentKeyIndex=counted.keyIndex;
    const count=counted.result;
    if(!Number.isSafeInteger(count.totalTokens)) throw Error('Token count unavailable');
    const output=Math.min(options.maxOutputTokens || 1024, 4096);
    // An explicit per-request ceiling, with margin for token-count differences.
    const reserveRates={...rates,inputUsdPerMillion:Math.max(rates.inputUsdPerMillion,rates.audioInputUsdPerMillion||0)};
    const reserve=Math.max(1,priceGeminiUsage({promptTokenCount:Math.ceil(count.totalTokens!*1.2)+128,candidatesTokenCount:output},reserveRates).credits);
    const reservation=await creditOperation(context.uid,'reserve',context.requestId,reserve);
    if(reservation.legacy) throw Error('Subscription changed; retry request');
    let intentRecorded=false;
    try {
      return await this.generateUnmetered({...options,modelOverride:model,maxOutputTokens:output}, async usage=>{
        const actual=priceGeminiUsage(usage,rates);
        const measured={model,feature:options.costContext?.feature || 'study',...actual};
        await creditOperation(context.uid,'prepare',context.requestId,actual.credits,measured);
        intentRecorded=true;
        // A failed commit is safe to retry with this permanent request ID.
        let failure:unknown;
        for(let attempt=0;attempt<3;attempt++){
          try{await creditOperation(context.uid,'settle',context.requestId,actual.credits,measured);return;}
          catch(error){failure=error;}
        }
        throw failure;
      },true);
    } catch(error) {
      // Measured intent is durable before settlement. A later balance/request
      // read settles it. Missing usage is refunded without inventing a charge.
      if(!intentRecorded){
        try{await creditOperation(context.uid,'release',context.requestId);}
        catch{console.error('[Credits] Refund deferred until reservation recovery');}
      }
      throw error;
    }
  }

  private async generateUnmetered(options: GenerateContentOptions, onUsage?: (usage:any)=>Promise<void>, creditMode=false): Promise<string> {
    const apiKeys = getApiKeys();
    if (apiKeys.length === 0) {
      throw new Error("GEMINI_API_KEY environment variable is missing.");
    }

    // Configure ordered fallback lists of model candidates for maximum resilience
    let modelsToTry: string[] = [];

    if (options.tier === "fast") {
      modelsToTry = ["gemini-2.5-flash-lite", "gemini-2.5-flash"];
    } else if (options.tier === "complex" || options.imageBase64 || options.videoBase64) {
      modelsToTry = ["gemini-2.5-flash", "gemini-2.5-flash-lite"];
    } else {
      modelsToTry = ["gemini-2.5-flash", "gemini-2.5-flash-lite"];
    }

    if (options.modelOverride) modelsToTry = [options.modelOverride];

    const contents: any[] = [];

    if (options.imageBase64) {
      contents.push({
        inlineData: {
          mimeType: options.imageMimeType || "image/png",
          data: options.imageBase64,
        },
      });
    }

    if (options.videoBase64) {
      contents.push({ inlineData: {
        mimeType: options.videoMimeType || "video/webm",
        data: options.videoBase64,
      } });
    }

    contents.push({
      text: options.prompt,
    });

    const config: any = creditMode ? {thinkingConfig: options.modelOverride?.startsWith("gemini-2.5-") ? {thinkingBudget:0} : {thinkingLevel:"minimal"}} : {};

    if (options.systemInstruction) {
      config.systemInstruction = options.systemInstruction;
    }

    if (options.temperature !== undefined) {
      config.temperature = options.temperature;
    }
    if (options.maxOutputTokens !== undefined) {
      config.maxOutputTokens = options.maxOutputTokens;
    }

    if (options.responseMimeType) {
      config.responseMimeType = options.responseMimeType;
    }

    if (options.responseSchema) {
      config.responseSchema = this.convertSchema(options.responseSchema);
    }

    let lastError: any = null;
    // One deadline covers all model/key fallbacks and stays below the app's
    // 120-second request timeout. The SDK signal aborts the active HTTP call.
    const deadline = AbortSignal.timeout(options.videoBase64 ? 110_000 : GEMINI_TOTAL_TIMEOUT_MS);
    const attemptTimeoutMs = options.videoBase64 ? 70_000
      : options.costContext?.feature === "study" ? 45_000 : GEMINI_ATTEMPT_TIMEOUT_MS;

    // Start from whichever key last worked, and rotate forward through the
    // rest of the list on quota exhaustion OR an auth/invalid-key error - a
    // single bad key at the front of GEMINI_API_KEYS must not block otherwise
    // valid keys later in the list. Any other error (bad prompt, network
    // blip) fails immediately instead of burning through every key
    // pointlessly, since those would fail identically for every key.
    for (let attempt = 0; attempt < apiKeys.length; attempt++) {
      if (deadline.aborted) throw aiTimeoutError();
      const keyIndex = (currentKeyIndex + attempt) % apiKeys.length;
      const apiKey = apiKeys[keyIndex];

      try {
        const result = await this.generateWithKey(apiKey, modelsToTry, contents, config, options.prompt, !!(options.imageBase64 || options.videoBase64), deadline, attemptTimeoutMs, options.costContext, onUsage);
        currentKeyIndex = keyIndex;
        return result;
      } catch (error: any) {
        if (deadline.aborted) throw aiTimeoutError();
        lastError = error;
        if (shouldTryNextKey(error) && apiKeys.length > 1) {
          const reason = isQuotaError(error) ? "exhausted" : "unusable (auth/key error)";
          console.error(`[BACKEND] API key #${keyIndex + 1}/${apiKeys.length} ${reason}, rotating to the next key.`);
          continue;
        }
        throw error;
      }
    }

    // Every key is exhausted
    throw lastError || new Error("All Gemini API keys failed to generate content.");
  }
}
