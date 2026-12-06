import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { getT } from '@/lib/i18n';
import { Icon } from '../../../icons';
import { TeacherForm } from '../../../teacher-form';
import { Notice, PageHead, type SP } from '../../../ui';

export default async function Page({ searchParams }: { searchParams: SP }) {
  await requireUser({ perm: 'teachers.edit' });
  const { t } = await getT();
  return <div className="formpage"><Link href="/teachers" className="backlink"><Icon name="back" />{t('Teachers')}</Link>
    <PageHead title={t('Add teacher')} /><Notice sp={await searchParams} /><TeacherForm t={t} /></div>;
}
