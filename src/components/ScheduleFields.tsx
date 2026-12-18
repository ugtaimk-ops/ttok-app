import GlassSelect from './GlassSelect';
const SCHEDULE_TYPE_OPTIONS=[{value:'study',label:'공부 📚'},{value:'assessment',label:'수행평가 📝'},{value:'exam',label:'시험 ✏️'},{value:'homework',label:'숙제 🗂️'}];
type Kind='assessment'|'exam'|'study'|'homework';
export default function ScheduleFields({title,subject,time,type,onTitle,onSubject,onTime,onType,darkMode}:{title:string;subject:string;time:string;type:Kind;onTitle:(v:string)=>void;onSubject:(v:string)=>void;onTime:(v:string)=>void;onType:(v:Kind)=>void;darkMode:boolean}){
 return <>                      <input
                        type="text"
                        required
                        value={title}
                        onChange={(e) => onTitle(e.target.value)}
                        placeholder="스케줄 제목 (예: 영어 숙제하기)"
                        className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl text-sm focus:outline-none"
                      />

                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          required
                          value={subject}
                          onChange={(e) => onSubject(e.target.value)}
                          placeholder="과목 (예: 영어)"
                          className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl text-sm focus:outline-none"
                        />
                        <input
                          type="text"
                          value={time}
                          onChange={(e) => onTime(e.target.value)}
                          placeholder="시간 (예: 오후 4:00)"
                          className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl text-sm focus:outline-none"
                        />
                      </div>

                      <div className="flex gap-2">
                        <div className="flex-1">
                          <GlassSelect
                            value={type}
                            onChange={(v) => onType(v as "assessment" | "exam" | "study" | "homework")}
                            options={SCHEDULE_TYPE_OPTIONS}
                            darkMode={darkMode}
                            placement="up"
                            triggerClassName="w-full flex items-center justify-between gap-2 px-2.5 py-2 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl text-sm text-slate-600 dark:text-slate-300 cursor-pointer"
                          />
                        </div>
                        <button data-ui="home-schedule-add-submit"
                          type="submit"
                          className="px-4 py-2 bg-brand text-white font-black rounded-xl text-sm cursor-pointer shadow-sm"
                        >
                          등록
                        </button>
                      </div></>;
}
