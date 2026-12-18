/** Target policy. Activation requires an approved server/store rollout.
 * Existing grant IDs retain their original amount until the next period. */
export const CREDIT_POLICY_VERSION = 8;
export const PLAN_CREDITS = { free: 1_000, basic: 50_000, pro: 120_000, max: 300_000 } as const;
export const creditPlans = [
  { id: 'basic', name: 'AI Basic', credits: PLAN_CREDITS.basic, price: 1900 },
  { id: 'pro', name: '똑 Pro', credits: PLAN_CREDITS.pro, price: 3900 },
  { id: 'max', name: '똑 Max', credits: PLAN_CREDITS.max, price: 9900 },
] as const;
export const LEGACY_PLUS_PRODUCTS = ['ttok_ai_plus_monthly'] as const;
export function purchasableCreditProducts(mapping: Record<string, unknown>): Record<string, string> {
  return Object.fromEntries(Object.entries(mapping).filter(([id, plan]) =>
    !LEGACY_PLUS_PRODUCTS.includes(id.split(':')[0] as typeof LEGACY_PLUS_PRODUCTS[number]) &&
    typeof plan==='string' && ['basic', 'pro', 'max'].includes(plan)).map(([id,plan])=>[id,String(plan)]));
}
