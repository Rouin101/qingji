import copy
import hashlib
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from core.projects import ProjectStore,ProjectConflict
from core.lifecycle import save_brief,add_observation
from core.question_synthesis import synthesize
from core.analysis_history import save_analysis,history,decide_analysis,validate_snapshot
from core.project_packages import export_package,import_package,_json_bytes
from core.project_backups import create_backup,restore_backup
from core.review import ReviewError
import server


class AnalysisDecisionTests(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory();self.addCleanup(temp.cleanup)
        self.store=ProjectStore(Path(temp.name)/'projects.sqlite3')
        p=self.store.create('虚构发现处理')
        p=save_brief(self.store,p['id'],p['version'],{'topic':'访谈','goal':'了解情况'},[{'id':'q1','text':'有哪些困难？'}],'field')
        self.p=add_observation(self.store,p['id'],p['version'],{'question_id':'q1','text':'甲说需要帮助。','consent_status':'confirmed'})
        o=self.p['lifecycle']['observations'][0]
        self.reply={'findings':[{'text':'甲报告需要帮助','citations':[{'observation_id':o['id'],'material_id':o['material_id'],'quote':'甲说需要帮助。'}]}],'differences':[],'questions':[],'limits':['仅一次记录']}
        saved=save_analysis(self.store,self.p,synthesize(self.p,'q1',lambda _:json.dumps(self.reply)))
        self.body={'history_id':saved['history_id'],'decision_version':0,'group':'findings','index':0,'status':'confirmed','text':'甲自述需要帮助，尚不能代表其他人。','note':'对照了甲的原文，保留样本限制。'}
    def decide(self,**changes):
        return decide_analysis(self.store,self.p['id'],self.p['version'],{**self.body,**changes},'虚构署名')
    def current(self):return history(self.store,self.p['id'],'q1')['history'][0]

    def test_confirm_then_reject_then_reopen_preserves_original_and_report(self):
        before=copy.deepcopy(self.p)
        for number,status in enumerate(['confirmed','rejected','pending']):
            self.p=self.decide(status=status,decision_version=number,note='第'+str(number)+'次核对说明')
        row=self.current()
        self.assertEqual([d['status'] for d in row['decisions']],['confirmed','rejected','pending'])
        self.assertEqual(row['analysis'],self.reply)
        self.assertEqual(self.p['report'],before['report'])
        self.assertEqual(self.p['lifecycle'],before['lifecycle'])
        self.assertEqual(self.p['version'],before['version']+3)
        self.assertTrue(row['current'])
        self.assertEqual(row['decisions'][0]['actor'],'虚构署名')

    def test_stale_windows_and_decision_revision_cannot_overwrite(self):
        self.decide()
        with self.assertRaises(ProjectConflict):self.decide(status='rejected')
        self.p=self.store.get(self.p['id'])
        with self.assertRaises(ProjectConflict):self.decide(status='rejected',decision_version=0)
        self.assertEqual(len(self.current()['decisions']),1)

    def test_source_changes_exclusion_and_import_prevent_confirmation(self):
        for mode in ('text','excluded'):
            with self.subTest(mode=mode):
                p=self.store.get(self.p['id']);mats=copy.deepcopy(p['materials'])
                if mode=='text':mats[0]['text']='来源已改'
                else:mats[0]['enabled']=False
                self.p=self.store.save(p['id'],p['version'],{'materials':mats})
                with self.assertRaises(ReviewError):self.decide()
        self.assertEqual(self.current()['decisions'],[])

    def test_cross_project_missing_and_archived_rejected(self):
        other=self.store.create('其他虚构项目')
        with self.assertRaises(ReviewError):decide_analysis(self.store,other['id'],other['version'],self.body)
        with self.assertRaises(ReviewError):self.decide(history_id='missing')
        self.p=self.store.update(self.p['id'],self.p['version'],lambda p:p.update(archived=True))
        with self.assertRaises(ReviewError):self.decide()

    def test_invalid_items_and_empty_note_leave_project_unchanged(self):
        for change in ({'group':'unknown'},{'index':True},{'index':5},{'status':'auto_verified'},{'text':''},{'note':''},{'text':'字'*801}):
            with self.subTest(change=change),self.assertRaises(ReviewError):self.decide(**change)
        self.assertEqual(self.store.get(self.p['id']),self.p)
        self.assertEqual(self.current()['decisions'],[])

    def test_package_and_backup_preserve_decisions_as_unverified_history(self):
        self.assertEqual(export_package(self.store,self.p['id'])['schema_version'],3)
        self.p=self.decide()
        package=export_package(self.store,self.p['id']);self.assertEqual(package['schema_version'],4)
        new=import_package(self.store,package)
        item=history(self.store,new['id'],'q1')['history'][0]
        self.assertEqual(item['decisions'],self.current()['decisions'])
        self.assertTrue(item['imported']);self.assertFalse(item['current'])
        # Restoring consent does not turn imported decisions into local confirmation.
        new=self.store.save(new['id'],new['version'],{'materials':[{**m,'consent_status':'confirmed'} for m in new['materials']]})
        with self.assertRaises(ReviewError):decide_analysis(self.store,new['id'],new['version'],{**self.body,'history_id':item['history_id'],'decision_version':1})
        backups=create_backup(self.store,self.p['id'],self.p['version'])
        restored=restore_backup(self.store,self.p['id'],backups[0]['id'])
        self.assertEqual(history(self.store,restored['id'],'q1')['history'][0]['decisions'],self.current()['decisions'])

    def test_downgrade_and_invalid_decision_in_package_rejected(self):
        self.p=self.decide();package=export_package(self.store,self.p['id'])
        downgraded=copy.deepcopy(package);downgraded['schema_version']=3
        with self.assertRaises(ReviewError):import_package(self.store,downgraded)
        package['payload']['analyses'][0]['decisions'][0]['index']=7
        package['sha256']=hashlib.sha256(_json_bytes(package['payload'])).hexdigest()
        with self.assertRaises(ReviewError):import_package(self.store,package)
        self.assertEqual(len(self.store.list()),1)

    def test_limit_and_server_route_without_model(self):
        with patch.object(server,'STORE',self.store),patch.object(server,'configured_completion',side_effect=AssertionError('No AI')):
            p=server.project_action({'action':'analysis_decision','id':self.p['id'],'version':self.p['version'],**self.body})
        self.p=p
        with patch('core.analysis_history.MAX_DECISIONS',1),self.assertRaises(ReviewError):self.decide(decision_version=1)
        self.assertEqual(len(self.current()['decisions']),1)


if __name__=='__main__':unittest.main()
