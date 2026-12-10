"""Create a fresh isolated synthetic project with controlled analysis; no model calls."""
import json
import sys
import time
from pathlib import Path

ROOT=Path(__file__).resolve().parent.parent
sys.path.insert(0,str(ROOT))
from core.projects import ProjectStore
from core.lifecycle import save_brief,add_observation
from core.question_synthesis import synthesize
from core.analysis_history import save_analysis
from scripts.qa_support import qa_database


def main():
    run='decisions-'+str(time.time_ns())
    store=ProjectStore(qa_database(ROOT/'.browser-test-output'/run/'projects.sqlite3'))
    p=store.create('虚构发现处理-'+run,report={'text':'作者已有正文。'})
    p=save_brief(store,p['id'],p['version'],{'topic':'虚构走访','goal':'了解情况'},[{'id':'q1','text':'遇到哪些困难？'},{'id':'q2','text':'还需要什么帮助？'}],'field')
    p=add_observation(store,p['id'],p['version'],{'question_id':'q1','text':'甲在最后一步需要帮助。','consent_status':'confirmed'})
    o=p['lifecycle']['observations'][0]
    cite={'observation_id':o['id'],'material_id':o['material_id'],'quote':'甲在最后一步需要帮助。'}
    data={'findings':[{'text':'甲报告需要帮助','citations':[cite]},{'text':'这份记录还不能说明其他人如何操作','citations':[cite]}],'differences':[],'questions':[],'limits':['仅一次记录，不代表总体']}
    saved=save_analysis(store,p,synthesize(p,'q1',lambda _:json.dumps(data)))
    out=ROOT/'design/iterations/2026-12-10/decisions';out.mkdir(parents=True,exist_ok=True)
    (out/'seed.json').write_text(json.dumps({'id':p['id'],'name':p['name'],'history_id':saved['history_id'],'data_dir':str(store.path.parent),'run':run}),encoding='utf-8')
    print(json.dumps({'data_dir':str(store.path.parent),'run':run},ensure_ascii=False))


if __name__=='__main__':main()
