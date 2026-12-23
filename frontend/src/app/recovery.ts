export const RECOVERY_FLUSH_EVENT='cubixrecipes:flush-recovery';
export type RecoveryReason='update'|'auth-session'|'pagehide';
/** Synchronous local snapshot only: never uploads drafts or sends credentials. */
export function flushLocalRecovery(reason:RecoveryReason='update'):boolean{
 return window.dispatchEvent(new CustomEvent(RECOVERY_FLUSH_EVENT,{cancelable:true,detail:{reason}}));
}
