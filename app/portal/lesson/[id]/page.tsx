import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { lessonFor, videoEmbed } from '@/lib/lms';
import { currentPortal } from '@/lib/portal';
import { today } from '@/lib/util';
import { markLesson } from '../../../portal-actions';
import { fmtDay } from '../../../course-ui';
import { Icon } from '../../../icons';
import { Submit } from '../../../submit';
import { type SP } from '../../../ui';
import { Linkify, PortalTop } from '../../portal-ui';

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const p = await currentPortal(), sp = await searchParams, { t } = await getT(), id = Number((await params).id) || 0;
  if (!p) redirect('/portal/login');
  const s = p.students.find((x) => x.id === Number(sp.s)) ?? p.students[0];
  if (!s) redirect('/portal');
  const x = await tenant(s.institute_id, async (q) => {
    const r = await lessonFor(q, s.id, id, today());
    if (!r) return null;
    const [l] = await q('SELECT title, notes, video_url, publish_on FROM lesson WHERE id=$1', [id]);
    return { ...r, full: l, files: r.l.locked ? [] : await q('SELECT id, name, size FROM lesson_file WHERE lesson_id=$1 ORDER BY id', [id]) };
  });
  if (!x) notFound();
  const { l, c, prev, next, full, files } = x, embed = videoEmbed(full.video_url), q = `?s=${s.id}`;
  return <><PortalTop signedIn title={s.institute} />
    <main className="pmain plesson">
      <Link href={`/portal${q}`} className="backlink"><Icon name="back" />{c.course ?? c.name}</Link>
      <div><small className="muted">{l.module} · {fmtDay(full.publish_on)}</small><h1>{full.title}</h1></div>
      {l.locked ? <section className="card empty"><span className="empty-ico"><Icon name="lock" /></span><b>{t('This lesson is locked')}</b>
        <p>{t('A fee for this class is overdue. Lessons you already had stay open. Pay the fee at the class to unlock this one.')}</p></section> : <>
        {embed ? <div className="pvideo"><iframe src={embed} title={full.title} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" /></div>
          : full.video_url ? <a className="btn" href={full.video_url} target="_blank" rel="noreferrer"><Icon name="play" />{t('Watch the video')}</a> : null}
        {full.notes && <section className="card pnotes"><h2>{t('Notes')}</h2><p><Linkify text={full.notes} /></p></section>}
        {files.length > 0 && <section className="card"><h2>{t('Files')}</h2><ul className="pfiles">{files.map((f: any) =>
          <li key={f.id}><a href={`/portal/file/${f.id}${q}`} target="_blank" rel="noreferrer"><Icon name="file" /><span><b>{f.name}</b><small>PDF · {f.size >= 1048576 ? `${(f.size / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(f.size / 1024))} KB`}</small></span><Icon name="download" /></a></li>)}</ul></section>}
        <form action={markLesson} className="pdone"><input type="hidden" name="s" value={s.id} /><input type="hidden" name="lesson" value={id} />
          {l.done ? <><span className="badge good"><Icon name="tick" />{t('Finished')}</span><button name="undo" value="1" className="linkbtn">{t('Mark as not finished')}</button></>
            : <><input type="hidden" name="go" value={next && !next.locked ? '1' : ''} /><Submit label={next && !next.locked ? t('Finished, next lesson') : t('Mark as finished')} busy={t('Saving…')} icon="tick" /></>}
        </form></>}
      <nav className="pnav">{prev ? <Link href={`/portal/lesson/${prev.id}${q}`} className="btn secondary"><Icon name="back" />{t('Previous')}</Link> : <span />}
        {next && <Link href={`/portal/lesson/${next.id}${q}`} className="btn secondary">{t('Next')}<Icon name="chevron" /></Link>}</nav>
    </main></>;
}
