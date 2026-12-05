import { requireUser } from '@/lib/auth';
import { getT } from '@/lib/i18n';
import { ClassForm } from '../../../class-form';
import { Notice, PageHead, type SP } from '../../../ui';
export default async function Page({ searchParams }: { searchParams: SP }) {
  await requireUser({ perm: 'classes.edit' }); const { t, lang } = await getT();
  return <div className="formpage"><PageHead back={['/classes', t('Classes')]} title={t('Add class')} />
    <Notice sp={await searchParams} /><ClassForm t={t} lang={lang} cancel="/classes" /></div>;
}
