import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { RECOVERY_FLUSH_EVENT,type RecoveryReason } from '../../app/recovery';
import { BookPreview } from './BookPreview';
import { CatalogueView } from './CatalogueView';
import type { Lang } from './catalog';
import {
  CloudError,
  deleteDraft,
  errorMessage,
  listDrafts,
  openDraft,
  saveDraft,
  type Meta
} from './cloud';
import {
  decodeScript,
  editRaw,
  getRecovery,
  maxBytes,
  newWorkbook,
  saveDownload,
  type Workbook
} from './document';
import { scriptWarnings } from './script';
import { appendResourceArticles, planResourceArticles } from './worldResources';
import { validateCloudRecipeFilename } from '../recipe-save/savePresets';
import './bestiary.css';
function validateOpenedDraft(value:unknown,expectedId:string):void {
  const d=value as {id?:unknown;filename?:unknown;revision?:unknown;source?:unknown};
  if(!d||d.id!==expectedId||typeof d.filename!=='string'||!d.filename.toLowerCase().endsWith('.zs')||typeof d.revision!=='number'||!Number.isInteger(d.revision)||d.revision<1||typeof d.source!=='string')throw Error('Unexpected draft response');
}
type LinkedDraft={id:string;edit:boolean};
type Props = { singleBook?:boolean; lang: Lang; server: string; userKey: string; linkedDraft?:LinkedDraft; onLinkHandled?:()=>void; renderIcon?:(raw:string)=>ReactNode; resolveItemName?:(raw:string)=>string|null };
export function BestiaryPage({ lang, server, singleBook=server==='hitech', userKey, linkedDraft, onLinkHandled, renderIcon, resolveItemName }: Props) {
  const ru = lang === 'ru';
  const key = 'cubix:bestiary:v1:' + JSON.stringify([server, userKey]);
  const [w, setW] = useState<Workbook>(() => getRecovery(key));
  const [mode, setMode] = useState<'book' | 'raw' | 'cloud' | 'preview'>(()=>singleBook||w.id&&!w.dirty?'preview':'book');
  const [canonical, setCanonical] = useState<Meta|null>(null);
  const [canonicalReady,setCanonicalReady]=useState(false);
  const [canonicalError,setCanonicalError]=useState('');
  const latest=useRef(w); latest.current=w;
  const [pendingLink,setPendingLink]=useState<LinkedDraft|null>(null);
  const linkHandled=useRef(onLinkHandled);
  linkHandled.current=onLinkHandled;
  const acknowledgeLink=()=>{setPendingLink(null);linkHandled.current?.();};
  const [generation, bump] = useState(0);
  const [busy, working] = useState(false);
  const [message, say] = useState('');
  const [drafts, list] = useState<Meta[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [reload, refresh] = useState(0);
  const [staged, setStaged] = useState(false);
  const uiRef=useRef({staged,mode,busy});uiRef.current={staged,mode,busy};
  const file = useRef<HTMLInputElement>(null);
  const [recoveryFailed, markRecovery] = useState(false);
  const [conflict, markConflict] = useState(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    try {
      sessionStorage.setItem(key, JSON.stringify(w));
      markRecovery(false);
    } catch {
      markRecovery(true);
    }
  }, [key, w]);
  const reloadPreparedUntil=useRef(0);
  useEffect(()=>{
    const writeRecovery=()=>{try{sessionStorage.setItem(key,JSON.stringify(w));return true;}catch{return false;}};
    const prepare=(event:Event)=>{
      const reason=(event as CustomEvent<{reason?:RecoveryReason}>).detail?.reason;
      if(staged&&reason!=='auth-session'){
        say(ru?'Примените незавершённые поля формы перед обновлением сайта.':'Apply pending form fields before updating.');
        event.preventDefault();return;
      }
      if(!writeRecovery()){
        markRecovery(true); event.preventDefault();return;
      }
      if(reason!=='auth-session')reloadPreparedUntil.current=Date.now()+1500;
    };
    const onExit=(e:BeforeUnloadEvent)=>{
      const recovered=writeRecovery();
      if((!recovered&&w.dirty)||staged||(w.dirty&&Date.now()>reloadPreparedUntil.current)){e.preventDefault();e.returnValue='';}
    };
    const pageHide=()=>{writeRecovery();};
    window.addEventListener(RECOVERY_FLUSH_EVENT,prepare);
    window.addEventListener('beforeunload',onExit);
    window.addEventListener('pagehide',pageHide);
    return()=>{window.removeEventListener(RECOVERY_FLUSH_EVENT,prepare);window.removeEventListener('beforeunload',onExit);window.removeEventListener('pagehide',pageHide);};
  },[key,w,staged,ru]);
  const allow = useCallback(
    () =>
      !staged ||
      window.confirm(
        ru
          ? 'В форме есть неприменённые поля. Оставить их без изменений?'
          : 'Discard the un-applied form fields?'
      ),
    [staged, ru]
  );
  useEffect(() => {
    const guard = (e: MouseEvent) => {
      const a =
        e.target instanceof Element ? e.target.closest('button,a') : null;
      if (
        a?.closest('.app-workspace-nav,[aria-label="mobile-app-navigation"]') &&
        !a.matches('[data-testid="workspace-tab-bestiary"]') &&
        !allow()
      ) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    document.addEventListener('click', guard, true);
    return () => document.removeEventListener('click', guard, true);
  }, [allow]);
  useEffect(() => {
    if (singleBook || mode !== 'cloud') return;
    const abort = new AbortController();
    setLoading(true);
    setLoadError('');
    listDrafts(server, abort.signal)
      .then((result) => {
        if (!abort.signal.aborted) list(result.drafts);
      })
      .catch((e) => {
        if (!abort.signal.aborted) setLoadError(errorMessage(e, ru));
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false);
      });
    return () => abort.abort();
  }, [server, mode, reload, ru, singleBook]);
  useEffect(()=>{
    if(!singleBook)return;
    const abort=new AbortController();
    let refreshing=false;
    const refreshCanonical=async(initial=false)=>{
      if(refreshing||abort.signal.aborted||(!initial&&(latest.current.dirty||uiRef.current.staged||uiRef.current.busy||uiRef.current.mode!=='preview')))return;
      refreshing=true;
      if(initial)working(true);
      try{
        const result=await listDrafts(server,abort.signal);
        const matches=result.drafts.filter(d=>d.filename.toLowerCase()==='cubixbestiary.zs');
        if(matches.length>1)throw Error(ru?'Найдено несколько основных книг. Сохранение отключено до устранения конфликта.':'Multiple canonical books found. Resolve the conflict before saving.');
        const meta=matches[0]??null;
        if(abort.signal.aborted)return;
        setCanonical(meta);
        if(meta&&!latest.current.dirty&&!uiRef.current.staged&&(latest.current.id!==meta.id||latest.current.revision!==meta.revision)){
          const d=await openDraft(server,meta.id,abort.signal);
          if(abort.signal.aborted||latest.current.dirty||uiRef.current.staged||(!initial&&uiRef.current.busy))return;
          validateOpenedDraft(d,meta.id);
          if(latest.current.id===d.id&&latest.current.revision>d.revision)return;
          setCanonical(d);
          setW({id:d.id,filename:d.filename,revision:d.revision,source:d.source,dirty:false});
          bump(x=>x+1);markConflict(false);
        }
        if(!meta&&!latest.current.dirty&&!uiRef.current.staged)setW(newWorkbook());
        if(abort.signal.aborted)return;
        setCanonicalReady(true);setCanonicalError('');
        if(initial&&linkedDraft){
          if(meta?.id===linkedDraft.id&&linkedDraft.edit&&!latest.current.dirty)setMode('book');
          linkHandled.current?.();
        }
      }catch(e){
        if(!abort.signal.aborted){setCanonicalReady(false);setCanonicalError(e instanceof CloudError||e instanceof TypeError?errorMessage(e,ru):e instanceof Error?e.message:String(e));}
      }finally{refreshing=false;if(initial&&!abort.signal.aborted)working(false);}
    };
    void refreshCanonical(true);
    const focus=()=>{if(document.visibilityState!=='hidden')void refreshCanonical();};
    const timer=window.setInterval(focus,60000);
    window.addEventListener('focus',focus);document.addEventListener('visibilitychange',focus);
    return()=>{abort.abort();window.clearInterval(timer);window.removeEventListener('focus',focus);document.removeEventListener('visibilitychange',focus);};
  // Explicit refresh and remount fetch the cloud; routine refresh never overwrites edits.
  },[singleBook,server,reload,ru]);
  const canReplace = () =>
    allow() &&
    (!w.dirty ||
      window.confirm(
        ru
          ? 'В текущем файле есть изменения. Заменить его?'
          : 'Replace the current file with unsaved changes?'
      ));
  const warnings = useMemo(() => scriptWarnings(w.source), [w.source]);
  const resourcePlan = useMemo(()=>planResourceArticles(server,w.source),[server,w.source]);
  const bytes = useMemo(
    () => new TextEncoder().encode(w.source).length,
    [w.source]
  );
  const install = (next: Workbook, target:'book'|'preview'='book') => {
    acknowledgeLink();
    setW(next);
    setStaged(false);
    bump((x) => x + 1);
    markConflict(false);
    setMode(target);
  };
  const patch = (source: string) => {
    setW((v) => ({ ...v, dirty: true, source }));
    say('');
  };
  const changeMode = (next: typeof mode) => {
    if (next !== mode && allow()) {
      setStaged(false);
      setMode(next);
      say('');
    }
  };
  const validFile = (exporting = false) => {
    const { filename, error } = validateCloudRecipeFilename(w.filename);
    if (!filename)
      throw Error(
        ru ? (error ?? 'Неверное имя .zs.') : 'Invalid .zs filename.'
      );
    if (bytes > maxBytes)
      throw Error(ru ? 'Файл больше 2 МиБ.' : 'File exceeds 2 MiB.');
    if (exporting && warnings.length)
      throw Error(
        ru
          ? 'Удалите изменяемый энергетический NBT перед скачиванием. В облаке можно сохранить исходный текст.'
          : warnings[0]
      );
    return filename;
  };
  async function save(copy = false) {
    if (staged) {
      say(
        ru
          ? 'Сначала нажмите «Применить к файлу» в форме.'
          : 'Apply the form to the file first.'
      );
      return;
    }
    if(singleBook&&(!canonicalReady||canonicalError||copy||w.id!==(canonical?.id??null))){say(ru?'Откройте актуальную общую книгу перед сохранением. Несохранённые данные можно скачать.':'Open the current canonical book before saving. Download unsaved data first.');return;}
    working(true);
    try {
      const name = singleBook?'cubixbestiary.zs':validFile();
      if(singleBook)validFile();
      const d = await saveDraft(
        server,
        name,
        w.source,
        copy ? null : w.id,
        w.revision
      );
      if (!mounted.current) return;
      setW({
        id: d.id,
        filename: d.filename,
        revision: d.revision,
        source: d.source,
        dirty: false
      });
      markConflict(false);
      if(singleBook){setCanonical(d);setCanonicalReady(true);}
      else refresh((v) => v + 1);
      say(
        (ru
          ? (singleBook?'Сохранено в общую книгу HiTech · версия ':'Сохранено в личное облако · версия ')
          : 'Saved in your cloud · revision ') + d.revision
      );
    } catch (e) {
      if (!mounted.current) return;
      markConflict(e instanceof CloudError && e.status === 409 && !e.capacity);
      say(
        e instanceof CloudError || e instanceof TypeError
          ? errorMessage(e, ru)
          : e instanceof Error
            ? e.message
            : String(e)
      );
    } finally {
      if (mounted.current) working(false);
    }
  }
  async function removeCloud(meta: Meta) {
    if (
      !window.confirm(
        ru
          ? 'Удалить личный облачный черновик «' +
              meta.filename +
              '» (версия ' +
              meta.revision +
              ')? Отменить удаление нельзя. Локально открытая копия останется.'
          : 'Permanently delete cloud draft ' +
              meta.filename +
              ' (revision ' +
              meta.revision +
              ')? Any open local copy will remain.'
      )
    )
      return;
    working(true);
    try {
      await deleteDraft(server, meta.id, meta.revision);
      if (!mounted.current) return;
      setW((v) =>
        v.id === meta.id ? { ...v, id: null, revision: 0, dirty: true } : v
      );
      refresh((v) => v + 1);
      say(
        ru
          ? 'Черновик удалён из облака.'
          : 'Draft deleted from your cloud shelf.'
      );
    } catch (e) {
      if (!mounted.current) return;
      if (e instanceof CloudError && (e.status === 409 || e.status === 404)) {
        say(
          ru
            ? 'Список изменился. Удаление не подтверждено; проверьте новую версию.'
            : 'Shelf changed. Deletion not confirmed; review the refreshed list.'
        );
        refresh((v) => v + 1);
      } else say(errorMessage(e, ru));
    } finally {
      if (mounted.current) working(false);
    }
  }
  async function open(id: string,target:'book'|'preview'='preview') {
    if (!canReplace()) return;
    working(true);
    try {
      const d = await openDraft(server, id);
      if (mounted.current) {
        validateOpenedDraft(d,id);
        if(singleBook){setCanonical(d);setCanonicalReady(true);setCanonicalError('');}
        install({
          id: d.id,
          filename: d.filename,
          revision: d.revision,
          source: d.source,
          dirty: false
        },target);
        say(ru ? 'Черновик открыт.' : 'Draft opened.');
      }
    } catch (e) {
      if (mounted.current) say(errorMessage(e, ru));
    } finally {
      if (mounted.current) working(false);
    }
  }
  // The URL is only a target. Let the authenticated, server-scoped API read it.
  // Never replace an unsaved recovery automatically, even if it has the same ID.
  useEffect(()=>{
    if(singleBook||!linkedDraft||!/^[a-f0-9]{32}$/.test(linkedDraft.id))return;
    if(w.dirty||staged){setPendingLink(linkedDraft);return;}
    const abort=new AbortController();
    working(true);say(ru?'Открываем черновик по ссылке…':'Opening linked draft…');
    openDraft(server,linkedDraft.id,abort.signal).then(d=>{
      if(abort.signal.aborted)return;
      validateOpenedDraft(d,linkedDraft.id);
      working(false);
      install({id:d.id,filename:d.filename,revision:d.revision,source:d.source,dirty:false},linkedDraft.edit?'book':'preview');
      say(ru?'Черновик по ссылке открыт.':'Linked draft opened.');
    }).catch(e=>{if(!abort.signal.aborted){setPendingLink(linkedDraft);say(errorMessage(e,ru));}})
      .finally(()=>{if(!abort.signal.aborted)working(false)});
    return()=>abort.abort();
    // Only the link target triggers this load. Any further local edits are
    // blocked while the request runs, and retry requires explicit confirmation.
  },[linkedDraft?.id,linkedDraft?.edit,server,singleBook]);
  async function importFile(f?: File) {
    if (!f || !canReplace()) return;
    if(singleBook&&!canonicalReady){say(ru?'Сначала откройте общую книгу из облака.':'Open the canonical cloud book first.');return;}
    if(singleBook&&canonical&&!window.confirm(ru?'Импорт заменит содержимое единой книги после сохранения. Продолжить?':'Import will replace the canonical book when saved. Continue?'))return;
    if (!/\.zs$/i.test(f.name) || f.size > maxBytes) {
      say(
        ru
          ? 'Выберите .zs до 2 МиБ. README нужен только как справка.'
          : 'Choose a .zs up to 2 MiB. The README is only a guide.'
      );
      return;
    }
    working(true);
    try {
      const source = decodeScript(await f.arrayBuffer());
      if (mounted.current) {
        install({
          id: singleBook?canonical?.id??null:null,
          filename: singleBook?'cubixbestiary.zs':f.name,
          revision: singleBook?canonical?.revision??0:0,
          source,
          dirty: true
        });
        say(
          ru
            ? (singleBook?'Файл импортирован. Сохранение обновит единую книгу HiTech.':'Файл открыт локально. Для копии в облаке нажмите «Сохранить».')
            : 'Opened locally. Select Save to keep a cloud copy.'
        );
      }
    } catch {
      if (mounted.current)
        say(
          ru
            ? 'Не удалось прочитать файл как UTF-8. Исходный черновик не изменён.'
            : 'Not a valid UTF-8 file. Your existing draft is unchanged.'
        );
    } finally {
      if (mounted.current) working(false);
    }
  }
  const download = () => {
    if (staged) {
      say(
        ru
          ? 'Сначала примените поля к файлу.'
          : 'Apply the form before downloading.'
      );
      return;
    }
    try {
      saveDownload(validFile(true), w.source);
      say(
        ru
          ? 'Файл передан браузеру для скачивания.'
          : 'File sent to your browser for download.'
      );
    } catch (e) {
      say(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <section className="best" aria-labelledby="best-title">
      <header className="best-hero">
        <span className="best-bookmark" aria-hidden="true">
          📖
        </span>
        <div>
          <div className="best-kicker">CUBIXWORLD · FIELD GUIDE</div>
          <h1 id="best-title">
            {ru ? 'Мастерская бестиария' : 'Bestiary workshop'}
          </h1>
          <p>
            {ru
              ? (singleBook?'Единая облачная книга HiTech. Просмотр, редактор и экспорт используют один файл.':'Соберите свою книгу: от первого биома до последней главы.')
              : 'Build your field guide, from the first biome to the final chapter.'}
          </p>
        </div>
        <span className="best-badge">
          {singleBook?'☁':'✎'} {singleBook?(ru?'Общая книга':'Canonical book'):(ru ? 'Черновик' : 'Draft')} · {server}
        </span>
      </header>
      <fieldset className="best-body" disabled={busy}>
        <div className="best-toolbar">
          <label className="best-file">
            <span>{ru ? 'Файл книги' : 'Book file'}</span>
            <input
              aria-label={ru ? 'Имя файла' : 'Filename'}
              value={w.filename}
              readOnly={singleBook}
              onChange={(e) =>
                setW({ ...w, filename: e.target.value, dirty: true })
              }
            />
          </label>
          <div className="best-row">
            {!singleBook&&<button
              type="button"
              onClick={() => {
                if (canReplace()) {
                  install(newWorkbook());
                  say('');
                }
              }}
            >
              ＋ {ru ? 'С нуля' : 'New'}
            </button>}
            <button type="button" disabled={singleBook&&!canonicalReady} onClick={() => file.current?.click()}>
              📂 {ru ? 'Открыть .zs' : 'Import .zs'}
            </button>
            <input
              type="file"
              className="best-hidden"
              ref={file}
              accept=".zs"
              aria-label="Import .zs"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                void importFile(f);
              }}
            />
            <button
              type="button"
              className="best-primary"
              disabled={singleBook&&(!canonicalReady||!!canonicalError)} onClick={() => void save()}
            >
              ☁ {ru ? 'Сохранить' : 'Save'}
            </button>
            {singleBook&&<button type="button" onClick={()=>{if(canonical&&w.dirty){void open(canonical.id,'preview');return;}if(!canReplace())return;setMode('preview');refresh(x=>x+1);}}>↻ {ru?'Обновить из облака':'Refresh cloud'}</button>}
            <button type="button" onClick={download}>
              ↓ {ru ? 'Скачать .zs' : 'Download .zs'}
            </button>
          </div>
        </div>
        <div className="best-tabs">
          <div className="best-row">
            {((singleBook?['preview','book','raw']:['preview','book','raw','cloud']) as (typeof mode)[]).map((m, i) => (
              <button
                type="button"
                aria-pressed={mode === m}
                onClick={() => changeMode(m)}
                key={m}
              >
                {
                  (ru
                    ? ['📖 Просмотр', '🪶 Редактор', '⌘ Исходник', '☁ Мои книги']
                    : ['📖 Preview', '🪶 Editor', '⌘ Source', '☁ My books'])[i]
                }
              </button>
            ))}
          </div>
          <small>
            {staged || w.dirty
              ? ru
                ? '● Не сохранено'
                : '● Unsaved'
              : w.id
                ? ru
                  ? '✓ В облаке'
                  : '✓ In cloud'
                : ru
                  ? '○ Только здесь'
                  : '○ Local only'}
            {w.revision ? ' · v' + w.revision : ''}
          </small>
        </div>
        {(!singleBook||canonicalReady)&&(resourcePlan.articles.length>0||resourcePlan.linkIds.length>0) && <aside className="best-notice" aria-label={ru?'Импорт ресурсов':'Resource import'}>
          <strong>⛏ {ru?'Ресурсы для игровой книги':'Resources for the in-game book'} · {resourcePlan.articles.length}</strong>
          <p>{ru?'Внешние сведения не входят в книгу, пока не импортированы. После добавления они сразу доступны в редакторе, просмотре и экспорте.':'External references are not book content until imported. Once added, they appear in the editor, preview and export.'}</p>
          <button type="button" className="best-primary" onClick={()=>{if(!allow())return;try{
            const next=appendResourceArticles(server,w.source);
            if(new TextEncoder().encode(next).length>maxBytes)throw Error(ru?'Файл больше 2 МиБ.':'File exceeds 2 MiB.');
            if(next!==w.source){patch(next);setStaged(false);setMode('preview');say(ru?'Статьи добавлены в книгу. Нажмите «Сохранить» для облачной копии.':'Articles added to the book. Select Save to store the cloud copy.');}
          }catch(e){say(e instanceof Error?e.message:String(e));}}}>{resourcePlan.articles.length? <>{ru?'＋ Заполнить книгу: ':'＋ Fill book: '}{resourcePlan.articles.length} {ru?'статей':'articles'} · {resourcePlan.resources} {ru?'ресурсов':'resources'}</> : (ru?'＋ Добавить игровую вкладку ресурсов':'＋ Add in-game resources tab')}</button>
        </aside>}
        {pendingLink&&<aside className="best-warn" aria-label={ru?'Черновик по ссылке':'Linked draft'}>
          <p>{w.dirty?(ru?'В открытом локальном файле есть изменения. Чтобы открыть другой файл из облака, сначала сохраните или скачайте текущий.':'Unsaved local changes. Save or download before replacing the current file.'):(ru?'Черновик по ссылке не открыт. Текущий файл не изменён.':'Linked draft not opened. Current file is unchanged.')}</p>
          <div className="best-row"><button type="button" className="best-primary" onClick={()=>void open(pendingLink.id,pendingLink.edit?'book':'preview')}>{ru?'Открыть файл по ссылке':'Open linked file'}</button>
          <button type="button" onClick={()=>{acknowledgeLink();say('')}}>{ru?'Оставить текущий файл':'Keep current file'}</button></div>
        </aside>}
        {singleBook&&canonicalError&&<p role="alert" className="best-warn">{canonicalError}</p>}
        {singleBook&&!canonicalReady&&!canonicalError&&<p role="status">{ru?'Загружаем общую книгу HiTech…':'Loading the canonical HiTech book…'}</p>}
        {singleBook&&canonicalReady&&!canonical&&!w.dirty&&<p className="best-notice">{ru?'Облачная книга ещё не создана. Импортируйте .zs и сохраните.':'No canonical book yet. Import .zs and save.'}</p>}
        {mode==='preview'&&(!singleBook||canonicalReady&&(canonical||w.dirty)||w.id!==null)&&<BookPreview source={w.source} filename={w.filename} lang={lang} onEdit={()=>changeMode('book')} renderIcon={renderIcon} resolveItemName={resolveItemName}/>}
        {message && (
          <div role="status" className="best-notice">
            {message}{' '}
            {conflict && !singleBook && (
              <button type="button" onClick={() => void save(true)}>
                {ru ? 'Сохранить отдельную копию' : 'Save separate copy'}
              </button>
            )}
          </div>
        )}
        {recoveryFailed && (
          <p className="best-warn">
            {ru
              ? 'Браузер не смог запомнить эту копию. Сохраните или скачайте перед выходом.'
              : 'Browser recovery unavailable. Save or download before leaving.'}
          </p>
        )}
        {warnings.length > 0 && (
          <p className="best-warn">
            {ru
              ? 'В исходнике есть изменяемый энергетический NBT. До скачивания удалите этот тег или укажите wildcard-метаданные без него.'
              : warnings[0]}
          </p>
        )}
        {mode === 'book' && (!singleBook||canonicalReady||w.dirty) && (
          <CatalogueView
            key={generation}
            source={w.source}
            lang={lang}
            patch={patch}
            setStaged={setStaged}
            allowSwitch={allow}
            goRaw={() => changeMode('raw')}
          />
        )}
        {mode === 'raw' && (
          <section className="best-box best-source">
            <div className="best-titleline">
              <h2>{ru ? 'Исходный .zs' : 'Script source'}</h2>
              <code>UTF-8 · {bytes.toLocaleString()} B</code>
            </div>
            <p>
              {ru
                ? 'Текст не выполняется. Комментарии, порядок строк и неизвестные команды остаются в файле.'
                : 'Inert text. Comments, statement order and unknown commands stay in the document.'}
            </p>
            <textarea
              spellCheck={false}
              aria-label={ru ? 'Исходный скрипт' : 'Script source'}
              value={w.source}
              onChange={(e) => patch(editRaw(w.source, e.target.value))}
            />
          </section>
        )}
        {!singleBook&&mode === 'cloud' && (
          <section className="best-box best-cloud">
            <div className="best-titleline">
              <div>
                <div className="best-kicker">
                  {ru ? 'ЛИЧНАЯ ПОЛКА' : 'PRIVATE SHELF'}
                </div>
                <h2>{ru ? 'Мои книги' : 'My books'}</h2>
              </div>
              <button type="button" onClick={() => refresh((x) => x + 1)}>
                ↻ {ru ? 'Обновить' : 'Refresh'}
              </button>
            </div>
            <p>
              {ru
                ? 'Только ваши черновики для выбранного сервера. Сохранение не применяет скрипт в игре.'
                : 'Your drafts for this server only. Saving does not apply the script in-game.'}
            </p>
            {loading ? (
              <p>{ru ? 'Загрузка…' : 'Loading…'}</p>
            ) : loadError ? (
              <p role="alert">{loadError}</p>
            ) : drafts.length ? (
              <div className="best-shelf">
                {drafts.map((d) => (
                  <div className="best-shelf-card" key={d.id}>
                    <button type="button" title={ru?'Посмотреть книгу':'View book'} onClick={() => void open(d.id,'preview')}>
                      <b>📗 {d.filename}</b>
                      <span>
                        v{d.revision} · {Math.ceil(d.size_bytes / 1024)} KiB ·{' '}
                        {new Date(d.updated_at).toLocaleDateString(
                          ru ? 'ru' : 'en'
                        )}
                      </span>
                    </button>
                    <button type="button" className="best-remove" aria-label={(ru?'Редактировать черновик ':'Edit draft ')+d.filename} title={ru?'Редактировать':'Edit'} onClick={()=>void open(d.id,'book')}>✏️</button>
                    <button
                      type="button"
                      className="best-remove"
                      aria-label={
                        (ru ? 'Удалить черновик ' : 'Delete draft ') +
                        d.filename
                      }
                      title={ru ? 'Удалить из облака' : 'Delete from cloud'}
                      onClick={() => void removeCloud(d)}
                    >
                      🗑
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="best-empty">
                {ru
                  ? 'Полка пока пуста. Откройте .zs или заполните книгу с нуля и нажмите «Сохранить».'
                  : 'Your shelf is empty. Import or create a field guide, then select Save.'}
              </p>
            )}
          </section>
        )}
        <footer className="best-foot">
          🔒{' '}
          {ru
            ? 'Черновик не меняет игровой сервер. В игру попадёт только файл, который вы сами установите.'
            : 'Drafts never change the game server. Only a file you install takes effect.'}
        </footer>
      </fieldset>
    </section>
  );
}
