import { requireUser } from '@/lib/auth';
import { getT } from '@/lib/i18n';
import { StudentForm } from '../../../student-form';
import { Notice, PageHead, type SP } from '../../../ui';
export default async function Page({ searchParams }: { searchParams: SP }) {
  await requireUser({ perm: 'students.edit' }); const { t } = await getT();
  return <div className="formpage"><PageHead back={['/students', t('Students')]} title={t('Add student')} sub={t('After saving, enrol the student in a class from the class page.')} />
    <Notice sp={await searchParams} /><StudentForm t={t} cancel="/students" /></div>;
}
