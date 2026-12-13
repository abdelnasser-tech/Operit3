import type {Request, Response} from '../src/api';

declare global {
  interface Window {
    MaintenanceHost?: {request:(payload:Request)=>Promise<unknown>};
  }
}
/** Calls the interface registered by the Compose WebView controller on every platform. */
export async function request<R extends Request>(payload:R):Promise<Response<R>> {
  if(typeof window.MaintenanceHost?.request!=='function') {
    throw Error('The maintenance interface is not ready yet; waiting for the host connection, please retry shortly.');
  }
  const result = await window.MaintenanceHost.request(payload) as {ok: boolean; data?: Response<R>; error?: string};
  if (!result || typeof result.ok !== 'boolean') throw Error('The maintenance interface returned an invalid result; reopen Maintenance Control.');
  if (!result.ok) throw Error(result.error || 'Maintenance operation failed, please retry.');
  return result.data as Response<R>;
}
