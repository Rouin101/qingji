import {useEffect,useRef,useState} from 'react';
import {useLocalDraft,DraftRecovery} from './LocalDraft.jsx';
import {draftText} from './draft-storage.js';

export default function AnalysisDecision({project,selection,busy,onSave,onClose,onDirty}){
  const {result,group,index,item,decision}=selection;
  const [fields,setFields]=useState({text:decision?.text||item.text,status:decision?.status||'confirmed',note:'',source_version:project.version,decision_version:(result.decisions||[]).length});
  const [saving,setSaving]=useState(false),[error,setError]=useState('');const lock=useRef(false),area=useRef(null);
  const backup=useLocalDraft({projectId:project.id,kind:`analysis-decision:${result.history_id}:${group}:${index}`,version:fields.source_version,value:fields,dirty:true,onRestore:v=>setFields({text:draftText(v,'text','',800),note:draftText(v,'note','',1000),status:['pending','confirmed','rejected'].includes(v.status)?v.status:'pending',source_version:Number.isInteger(v.source_version)?v.source_version:0,decision_version:Number.isInteger(v.decision_version)?v.decision_version:-1})});
  useEffect(()=>{onDirty(true);area.current?.focus();area.current?.scrollIntoView({block:'center'});const warn=e=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',warn);return()=>{onDirty(false);window.removeEventListener('beforeunload',warn);};},[onDirty]);
  async function save(e){e.preventDefault();if(lock.current||busy)return;lock.current=true;setSaving(true);setError('');
    try{await onSave({...fields,version:fields.source_version,history_id:result.history_id,group,index});backup.clear();onClose();}catch(e){setError(e.message);}finally{lock.current=false;setSaving(false);}}
  function close(){if(window.confirm('放弃这份未保存的发现处理草稿？')){backup.clear();onClose();}}
  return <form className="practice-record-form analysis-decision" aria-label="处理阶段发现" onSubmit={save}>
    <h3>核对并处理这条候选</h3><p className="compact-note">团队确认表示决定采用这份表述，不替代事实核验或报告复核。原候选和引文会保留，修改不会覆盖原文。</p>
    <details><summary>原始 AI 候选与来源</summary><p>{item.text}</p>{item.citations.map((c,i)=><blockquote key={i}>{c.quote}<small> · 材料 {c.material_id}</small></blockquote>)}</details>
    <DraftRecovery draft={backup} busy={busy||saving}/>
    <fieldset disabled={busy||saving}>
      <label>团队表述<textarea ref={area} required maxLength={800} rows={4} value={fields.text} onChange={e=>setFields({...fields,text:e.target.value})}/></label>
      <label>处理结果<select value={fields.status} onChange={e=>setFields({...fields,status:e.target.value})}><option value="confirmed">团队确认采用</option><option value="rejected">暂不采用</option><option value="pending">退回待核对</option></select></label>
      <label>处理说明<textarea required maxLength={1000} rows={2} placeholder="说明核对了什么、适用边界或暂不采用的原因" value={fields.note} onChange={e=>setFields({...fields,note:e.target.value})}/></label>
      {fields.source_version!==project.version&&<p role="alert">项目版本已变化，请先保留输入，重新打开并核对来源后再处理。</p>}
      {error&&<p role="alert">{error}</p>}
      <div className="question-actions"><button className="primary" disabled={fields.source_version!==project.version||!fields.text.trim()||!fields.note.trim()}>保存处理结果</button><button type="button" className="text-button" onClick={close}>放弃处理草稿</button></div>
    </fieldset>
  </form>;
}
