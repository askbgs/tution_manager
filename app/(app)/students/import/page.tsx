import { requireUser } from '@/lib/auth';
import { getT } from '@/lib/i18n';
import { importStudents } from '../../../actions';
import { Icon } from '../../../icons';
import { Notice, PageHead, type SP } from '../../../ui';
export default async function Page({ searchParams }: { searchParams: SP }) {
  await requireUser({ perm: 'students.edit' }); const { t } = await getT();
  const cols = [['name', t('Required')], ['parent_name', ''], ['parent_phone', '077 123 4567'], ['parent_email', ''], ['channel', 'whatsapp · sms · email · whatsapp;email'], ['language', 'ta · en'], ['consent', 'yes · no'], ['class', t('Existing class name')]];
  return <div className="formpage"><PageHead back={['/students', t('Students')]} title={t('Import CSV')} sub={t('Bring in a whole class list at once.')} />
    <Notice sp={await searchParams} />
    <form action={importStudents} className="card dropzone big"><span className="empty-ico"><Icon name="upload" /></span><b>{t('Choose a CSV file')}</b>
      <p className="muted">{t('Save your Excel sheet as "CSV UTF-8". Up to 500 KB.')}</p>
      <input type="file" name="file" accept=".csv" required aria-label={t('Choose file')} /><button>{t('Import CSV')}</button></form>
    <section className="card"><div className="card-head"><h2>{t('Columns')}</h2><a href="/sample-students.csv" className="btn secondary sm"><Icon name="upload" />{t('Download sample')}</a></div>
      <div className="colgrid">{cols.map(([c, h]) => <div key={c}><code>{c}</code><small>{h}</small></div>)}</div>
      <p className="muted small">{t('If any row has a problem, nothing is imported and the row number is shown. Students already on the list are skipped.')}</p></section></div>;
}
