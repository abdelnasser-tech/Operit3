import { type Project,LIMITS,copy } from '../../src/shared/model';
import { parseProject } from '../../src/shared/validation';
import { wasmModule } from './wasm-loader';
import type { AudioAnalysis } from './wav';
declare const __RENDER_WORKER_SOURCE__:string;
interface Result {bytes:Uint8Array;peak:number;duration:number;dropped:number;analysis:AudioAnalysis;backend:string;memoryBytes:number}
let busy=false;
export async function renderWav(raw:Project,progress:(s:string)=>void=()=>undefined):Promise<Result>{
  if(busy)throw Error('An export job is already running');
  const project=parseProject(copy(raw));
  if(project.bars*project.beatsPerBar*60/project.bpm>LIMITS.renderSeconds)throw Error(`Offline rendering is limited to ${LIMITS.renderSeconds} seconds`);
  busy=true;let worker:Worker|undefined;let timer:ReturnType<typeof setTimeout>|undefined;
  const url=URL.createObjectURL(new Blob([__RENDER_WORKER_SOURCE__],{type:'text/javascript'}));
  try{
    progress('Compiling WASM DSP...');const module=await wasmModule();worker=new Worker(url);
    return await new Promise<Result>((resolve,reject)=>{
      timer=setTimeout(()=>reject(Error('WASM export timed out, worker terminated')),180000);
      worker!.onerror=e=>reject(Error(e.message||'Export thread failed'));
      worker!.onmessage=({data})=>{if(data.error)reject(Error(data.error));else if(data.progress)progress(data.progress);else if(data.result)resolve(data.result);};
      worker!.postMessage({module,project});
    });
  }finally{if(timer)clearTimeout(timer);worker?.terminate();URL.revokeObjectURL(url);busy=false;}
}
