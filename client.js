window.__ModuleLoader__.load({
  id: '@uniepopep/dsh-request-body-guard',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useRef, useSyncExternalStore } = React;
    const PAGE = 'body-budget-guard';
    const CONFIG_KEY = '@uniepopep/dsh-request-body-guard#local-request-body-guard';
    const NS = 'bodyBudgetGuard';
    const defaults = { enabled: true, mode: 'observe', totalMiB: 8, imageMiB: 5,
      maxImages: 24, keepRecent: 5, providers: [] };
    const copy = {
      zh: {
        title: '请求体探测与减负', summary: '配置发送预算，检查会话并手动减重旧图片。',
        back: '返回会话', open: '打开请求体探测与减负', config: '发送预算', enabled: '启用发送前检查',
        mode: '检查模式', observe: '仅观察', block: '超预算时本地阻断', totalMiB: '总预算（MiB）',
        imageMiB: '图片预算（MiB）', maxImages: '图片数量上限', keepRecent: '保留最近图片数',
        providers: '供应商 ID（每行一个，空白表示全部）', save: '保存预算', saved: '预算已保存。',
        saving: '正在保存…', invalid: '请填写有效预算：MiB 为 0.001–1024；图片数为整数 1–100000；保留数为整数 0–100000。',
        saveFailed: '保存未获接受，可能配置已更新或不可写。草稿已保留；请复制草稿并重新打开配置页载入最新值后再保存。',
        unavailable: '原生配置尚未就绪或不可写。', session: '目标会话', caller: '执行命令的已打开会话',
        noSession: '请先在侧栏打开任一会话，再回到请求体探测与减负。此页不会发送模型消息。',
        choose: '选择会话', refresh: '刷新在线会话', check: '检查请求体', preview: '预览普通减重',
        aggressive: '预览全部旧图片（all-old）', working: '正在处理…', busy: '运行中', idle: '空闲',
        idleHint: '仅确认减重要求目标会话空闲；检查、预览与保存预算均可在运行中执行。',
        estimate: '以下为语义内容估算，非最终传输体（wire）实测；当前会话估算不含下次请求的 system/tools。',
        current: '当前会话估算', total: '总量 / 预算', images: '图片 base64 / 预算', count: '图片数 / 上限',
        over: '超出预算', within: '预算内', single: '仅减重图片仍不足以满足总预算，请检查文本、工具或提高预算。',
        last: '最近发送前报告（含当次 system/tools 等估算）', noLast: '尚无最近发送前报告。',
        plan: '减重预览', selected: '待卸载图片', kept: '保留图片', freed: '预计减少', expiry: '预览到期',
        expired: '预览已到期，请重新预览。', remaining: '减重后仍可能超总预算', remainingImages: '减重后仍超图片预算',
        after: '减重后总量估算', confirm: '确认卸载以上旧图片', cancel: '取消预览',
        confirmNote: '确认后将持久记录图片卸载，保留原始附件。只执行本次预览选中的图片；不向模型发消息。',
        emptyPlan: '没有可卸载的图片。', applied: '减重完成，原始附件已保留。', failure: '操作失败',
        protocol: 'Host 返回了无法识别的结果，请检查插件版本。', unknown: '命令不可用，请检查 Host 插件是否已启用。',
        dirty: '存在未保存的预算；会话检查和预览使用已保存的预算。',
      },
      en: {
        title: 'dsh-request-body-guard', summary: 'Set sending budgets, inspect sessions and reduce old images manually.',
        back: 'Back to conversation', open: 'Open dsh-request-body-guard', config: 'Sending budgets', enabled: 'Enable pre-send checks',
        mode: 'Check mode', observe: 'Observe only', block: 'Block locally when over budget', totalMiB: 'Total budget (MiB)',
        imageMiB: 'Image budget (MiB)', maxImages: 'Maximum image count', keepRecent: 'Recent images to keep',
        providers: 'Provider IDs (one per line; empty means all)', save: 'Save budgets', saved: 'Budgets saved.',
        saving: 'Saving…', invalid: 'Enter valid budgets: MiB 0.001–1024; integer image limit 1–100000; integer recent count 0–100000.',
        saveFailed: 'Save was refused; configuration may have changed or be read-only. Your draft is preserved. Copy it, reopen configuration to load current values, then save again.',
        unavailable: 'Native configuration is not ready or is read-only.', session: 'Target session', caller: 'Opened session used to run commands',
        noSession: 'Open any conversation from the sidebar, then return to dsh-request-body-guard. No model messages are sent.',
        choose: 'Select a session', refresh: 'Refresh live sessions', check: 'Check request body', preview: 'Preview normal reduction',
        aggressive: 'Preview all old images (all-old)', working: 'Working…', busy: 'Running', idle: 'Idle',
        idleHint: 'Only confirming reduction requires an idle target. Checking, previewing and saving work while running.',
        estimate: 'Semantic-content estimate, not measured wire bytes. The current surface excludes the next request’s system/tools.',
        current: 'Current session estimate', total: 'Total / budget', images: 'Image base64 / budget', count: 'Images / limit',
        over: 'Over budget', within: 'Within budget', single: 'Image reduction alone cannot meet the total budget. Review text/tools or increase the budget.',
        last: 'Last pre-send report (including that request’s system/tools estimates)', noLast: 'No pre-send report yet.',
        plan: 'Reduction preview', selected: 'Images to offload', kept: 'Images retained', freed: 'Estimated reduction', expiry: 'Preview expires',
        expired: 'Preview expired. Create another preview.', remaining: 'Total budget may still be exceeded', remainingImages: 'Image budget still exceeded',
        after: 'Estimated total after reduction', confirm: 'Confirm offloading these old images', cancel: 'Cancel preview',
        confirmNote: 'Confirmation persists an offload record and preserves original attachments. Only this preview’s images are affected. No model message is sent.',
        emptyPlan: 'No images can be offloaded.', applied: 'Reduction complete. Original attachments are preserved.', failure: 'Operation failed',
        protocol: 'Unrecognized Host result. Check plugin versions.', unknown: 'Command unavailable. Check that the Host plugin is enabled.',
        dirty: 'Unsaved budgets. Session checks and previews use saved budgets.',
      },
    };
    const css = `.bbg{height:100%;overflow:auto;box-sizing:border-box;padding:24px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-base);font:inherit}.bbg *{box-sizing:border-box}.bbg-wrap{max-width:960px;margin:0 auto;display:grid;gap:20px}.bbg h1{font-size:22px;margin:0}.bbg h2{font-size:16px;margin:0 0 12px}.bbg p{line-height:1.6;margin:8px 0}.bbg-card{padding:18px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1)}.bbg-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:14px}.bbg label{display:flex;flex-direction:column;gap:6px;font-size:13px}.bbg input:not([type=checkbox]),.bbg select,.bbg textarea{font:inherit;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-base);border:1px solid var(--dsw-alias-border-l2);border-radius:6px;padding:8px;width:100%;min-width:0}.bbg textarea{min-height:80px;resize:vertical}.bbg-row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}.bbg button,.bbg-entry{font:inherit;font-size:13px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);border-radius:6px;padding:7px 12px;cursor:pointer}.bbg button:disabled{opacity:.5;cursor:default}.bbg button:focus-visible,.bbg-entry:focus-visible,.bbg input:focus-visible,.bbg select:focus-visible,.bbg textarea:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}.bbg .bbg-primary{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary)}.bbg-muted{color:var(--dsw-alias-label-secondary);font-size:13px}.bbg-error{color:var(--dsw-alias-state-error-primary)}.bbg-warning{color:var(--dsw-alias-state-warn-primary)}.bbg-success{color:var(--dsw-alias-state-success-primary)}.bbg dl{display:grid;grid-template-columns:minmax(100px,1fr) minmax(100px,2fr);gap:8px;margin:8px 0}.bbg dt{color:var(--dsw-alias-label-secondary)}.bbg dd{margin:0;overflow-wrap:anywhere}.bbg details{margin-top:14px}.bbg summary{cursor:pointer}.bbg-check{flex-direction:row!important;align-items:center}.bbg-entry{white-space:nowrap}@media(max-width:560px){.bbg{padding:14px}.bbg-card{padding:14px}.bbg dl{grid-template-columns:1fr}.bbg dd{margin-bottom:6px}}`;
    const errorText = error => error instanceof Error ? error.message : String(error);
    const bytes = value => Number.isFinite(value) ? `${(value / 1048576).toFixed(2)} MiB` : '—';
    const draftOf = value => ({ ...defaults, ...value,
      providers: Array.isArray(value?.providers) ? value.providers.join('\n') : '' });
    function patchOf(draft) {
      const patch = { enabled: draft.enabled, mode: draft.mode,
        providers: [...new Set(draft.providers.split(/[\n,]/).map(v => v.trim()).filter(Boolean))] };
      for (const key of ['totalMiB', 'imageMiB', 'maxImages', 'keepRecent']) {
        if (String(draft[key]).trim() === '') return null;
        patch[key] = Number(draft[key]);
      }
      if (typeof patch.enabled !== 'boolean' || !['observe', 'block'].includes(patch.mode)) return null;
      if (['totalMiB', 'imageMiB'].some(key => !Number.isFinite(patch[key]) || patch[key] < .001 || patch[key] > 1024)) return null;
      if (!Number.isSafeInteger(patch.maxImages) || patch.maxImages < 1 || patch.maxImages > 100000
        || !Number.isSafeInteger(patch.keepRecent) || patch.keepRecent < 0 || patch.keepRecent > 100000) return null;
      return patch;
    }
    function unwrap(result, t) {
      if (!result?.ok) throw new Error(result?.error?.message || t('protocol'));
      if (!result.value) throw new Error(t('unknown'));
      let body;
      try { body = JSON.parse(result.value.result?.text); }
      catch { throw new Error(t('protocol')); }
      if (body?.ok === false) throw new Error(String(body.error || t('failure')));
      if (body?.ok !== true || !Object.hasOwn(body, 'data')) throw new Error(t('protocol'));
      return body.data;
    }
    return {
      inject: ['slots', 'layout', 'locale', 'remote', 'remote.session', 'remote.commands'],
      apply(ctx) {
        let preferredCaller = null;
        ctx.effect(() => ctx.locale.register(NS, { zh: copy.zh, en: copy.en }), 'body guard locale');
        function useText() {
          useSyncExternalStore(fn => ctx.locale.subscribe(fn), () => ctx.locale.getLocale());
          return key => ctx.locale.resolveText({ zh: copy.zh[key], en: copy.en[key] });
        }
        async function command(caller, request, t, signal) {
          if (!caller) throw new Error(t('noSession'));
          return unwrap(await ctx.remote.commands.execute(caller,
            '/body-panel ' + JSON.stringify(request), [], signal), t);
        }
        function Button({ children, ...props }) { return h('button', { type: 'button', ...props }, children); }
        function PanelIcon({ size = 18 }) {
          return h('span', { 'aria-hidden': true, style: { width: size, height: size,
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 10, fontWeight: 600, lineHeight: 1 } }, 'RB');
        }
        function BudgetEditor({ value, native, onSave, onSaved, disabled = false }) {
          const t = useText();
          const [draft, setDraft] = useState(() => draftOf(value));
          const [dirty, setDirty] = useState(false);
          const [saving, setSaving] = useState(false);
          const [message, setMessage] = useState(null);
          const revision = useRef(native?.state.revision);
          const mounted = useRef(true);
          useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
          useEffect(() => {
            if (!dirty) { setDraft(draftOf(value)); revision.current = native?.state.revision; }
          }, [value, native?.state.revision, dirty]);
          const change = (key, next) => { setDraft(old => ({ ...old, [key]: next })); setDirty(true); setMessage(null); };
          async function save(event) {
            event.preventDefault();
            if (saving || disabled) return;
            const patch = patchOf(draft);
            if (!patch) { setMessage({ error: true, text: t('invalid') }); return; }
            setSaving(true); setMessage(null);
            try {
              if (native) {
                if (native.state.status !== 'ready' || !native.state.writable) throw new Error(t('unavailable'));
                const accepted = await native.mutate(Object.entries(patch).map(([key, value]) =>
                  ({ op: 'set', path: [key], value })), revision.current);
                if (!accepted) throw new Error(t('saveFailed'));
              } else await onSave(patch);
              if (!mounted.current) return;
              setDirty(false); setMessage({ error: false, text: t('saved') }); onSaved?.();
            } catch (error) {
              if (mounted.current) setMessage({ error: true, text: errorText(error) });
            } finally { if (mounted.current) setSaving(false); }
          }
          const field = key => h('label', { key }, t(key), h('input', {
            type: 'number', min: key.endsWith('MiB') ? .001 : key === 'maxImages' ? 1 : 0,
            max: key.endsWith('MiB') ? 1024 : 100000, step: key.endsWith('MiB') ? 'any' : 1,
            value: draft[key], disabled: saving, onChange: e => change(key, e.target.value), required: true,
          }));
          return h('form', { onSubmit: save }, h('h2', null, t('config')),
            h('fieldset', { disabled: saving || disabled, style: { border: 0, padding: 0, margin: 0, minWidth: 0 } },
              h('label', { className: 'bbg-check' }, h('input', { type: 'checkbox', checked: draft.enabled,
                onChange: e => change('enabled', e.target.checked) }), t('enabled')),
              h('div', { className: 'bbg-grid', style: { marginTop: 14 } },
                h('label', null, t('mode'), h('select', { value: draft.mode,
                  onChange: e => change('mode', e.target.value) },
                h('option', { value: 'observe' }, t('observe')), h('option', { value: 'block' }, t('block')))),
                ...['totalMiB', 'imageMiB', 'maxImages', 'keepRecent'].map(field)),
              h('label', { style: { marginTop: 14 } }, t('providers'), h('textarea', {
                value: draft.providers, onChange: e => change('providers', e.target.value), spellCheck: false,
              }))),
            dirty && h('p', { className: 'bbg-warning' }, t('dirty')),
            message && h('p', { role: message.error ? 'alert' : 'status',
              className: message.error ? 'bbg-error' : 'bbg-success' }, message.text),
            h('div', { className: 'bbg-row', style: { marginTop: 14 } }, h('button', {
              type: 'submit', className: 'bbg-primary', disabled: saving || disabled || (native
                && (native.state.status !== 'ready' || !native.state.writable)),
            }, t(saving ? 'saving' : 'save'))));
        }
        function Config(props) {
          const t = useText();
          if (props.view === 'summary') return t('summary');
          return h('div', { className: 'bbg' }, h('style', null, css),
            props.form ? h(BudgetEditor, { value: props.form.state.value, native: props.form })
              : h('p', { role: 'status' }, t('unavailable')),
            h('div', { style: { marginTop: 16 } }, h(Entry, props)));
        }
        function Report({ report, title }) {
          const t = useText();
          return h('section', null, h('h2', null, title), h('dl', null,
            h('dt', null, t('total')), h('dd', null, `${bytes(report.totalEstimateBytes)} / ${bytes(report.limits?.totalBytes)}`),
            h('dt', null, t('images')), h('dd', null, `${bytes(report.imageBase64Bytes)} / ${bytes(report.limits?.imageBytes)}`),
            h('dt', null, t('count')), h('dd', null, `${report.retainedImages ?? '—'} / ${report.limits?.maxImages ?? '—'}`)),
            h('p', { className: report.overTotal || report.overImages || report.overImageBytes ? 'bbg-warning' : 'bbg-success' },
              t(report.overTotal || report.overImages || report.overImageBytes ? 'over' : 'within')),
            report.imageOnlyReductionInsufficient && h('p', { className: 'bbg-warning' }, t('single')));
        }
        function Page(props) {
          const t = useText();
          const catalog = props.useSessions(value => value);
          const statuses = props.useSessionStatus(value => value);
          const candidates = catalog.ids.map(id => catalog.byId[id]);
          const suggested = preferredCaller || candidates.find(row =>
            Object.values(row.retainedBy || {}).some(count => count > 0))?.id || '';
          const [liveIds, setLiveIds] = useState([]);
          const [caller, setCaller] = useState('');
          const [target, setTarget] = useState('');
          const [sessions, setSessions] = useState([]);
          const [config, setConfig] = useState(null);
          const [report, setReport] = useState(null);
          const [plan, setPlan] = useState(null);
          const [error, setError] = useState(null);
          const [notice, setNotice] = useState(null);
          const [pending, setPending] = useState(null);
          const [savingConfig, setSavingConfig] = useState(false);
          const [clock, setClock] = useState(Date.now());
          const epoch = useRef(0);
          const active = useRef(null);
          useEffect(() => () => { epoch.current++; active.current?.abort(); }, []);
          const unwrapLive = result => {
            if (!result?.ok) throw new Error(result?.error?.message || t('protocol'));
            if (!Array.isArray(result.value?.items)) throw new Error(t('protocol'));
            return result.value.items.filter(row => row.agentAvailable).map(row => row.sessionId);
          };
          useEffect(() => {
            const controller = new AbortController();
            ctx.remote.session.list({}, controller.signal).then(result => {
              if (controller.signal.aborted) return;
              const ids = unwrapLive(result);
              setLiveIds(ids);
              const chosen = ids.includes(suggested) ? suggested : ids[0] || '';
              setCaller(chosen); setTarget(chosen);
            }).catch(error => { if (!controller.signal.aborted) setError(errorText(error)); });
            return () => controller.abort();
          }, []);
          async function load(id, signal) {
            const [list, settings] = await Promise.all([
              command(id, { action: 'list' }, t, signal), command(id, { action: 'config' }, t, signal),
            ]);
            return { list, settings };
          }
          useEffect(() => {
            const controller = new AbortController();
            const serial = ++epoch.current;
            active.current?.abort(); active.current = controller;
            setPlan(null); setReport(null); setSessions([]); setConfig(null);
            if (!caller) { setPending(null); return () => controller.abort(); }
            setError(null); setPending('load');
            load(caller, controller.signal).then(({ list, settings }) => {
              if (epoch.current !== serial || controller.signal.aborted) return;
              setSessions(list); setConfig(settings);
              setTarget(old => list.some(row => row.id === old) ? old : list[0]?.id || '');
            }).catch(error => {
              if (!controller.signal.aborted && epoch.current === serial) setError(errorText(error));
            }).finally(() => { if (epoch.current === serial) setPending(null); });
            return () => controller.abort();
          }, [caller]);
          useEffect(() => {
            if (!plan) return undefined;
            setClock(Date.now());
            const timer = setInterval(() => setClock(Date.now()), 1000);
            return () => clearInterval(timer);
          }, [plan]);
          const selected = sessions.find(row => row.id === target);
          const busy = statuses.get(target)?.running ?? selected?.busy ?? true;
          const expired = plan && (!Number.isFinite(Date.parse(plan.expiresAt)) || Date.parse(plan.expiresAt) <= clock);
          async function run(action, aggressive = false) {
            if (pending || savingConfig || !caller || !target) return;
            const serial = ++epoch.current;
            const controller = new AbortController(); active.current?.abort(); active.current = controller;
            setPending(action); setError(null); setNotice(null);
            const confirmedPlan = plan;
            setPlan(null);
            try {
              if (action === 'apply' && (!confirmedPlan?.token || Date.parse(confirmedPlan.expiresAt) <= Date.now()))
                throw new Error(t('expired'));
              const result = await command(caller, { action, sessionId: target,
                ...(action === 'preview' ? { aggressive } : {}),
                ...(action === 'apply' ? { token: confirmedPlan.token } : {}),
              }, t, controller.signal);
              if (epoch.current !== serial) return;
              if (action === 'check') setReport(result);
              if (action === 'preview') setPlan(result);
              if (action === 'apply') {
                setNotice(t('applied')); setReport(null);
                const list = await command(caller, { action: 'list' }, t, controller.signal);
                if (epoch.current === serial) setSessions(list);
              }
            } catch (error) { if (!controller.signal.aborted && epoch.current === serial) setError(errorText(error)); }
            finally { if (epoch.current === serial) setPending(null); }
          }
          async function refresh() {
            if (pending || savingConfig) return;
            const serial = ++epoch.current;
            const controller = new AbortController(); active.current?.abort(); active.current = controller;
            setPending('load'); setError(null); setPlan(null); setReport(null);
            try {
              const ids = unwrapLive(await ctx.remote.session.list({}, controller.signal));
              if (epoch.current !== serial) return;
              setLiveIds(ids);
              const nextCaller = ids.includes(caller) ? caller : ids[0] || '';
              if (nextCaller !== caller) { setCaller(nextCaller); return; }
              if (!nextCaller) { setSessions([]); setConfig(null); setTarget(''); return; }
              const result = await load(nextCaller, controller.signal);
              if (epoch.current !== serial) return;
              setSessions(result.list); setConfig(result.settings);
              setTarget(old => result.list.some(row => row.id === old) ? old : result.list[0]?.id || '');
            } catch (error) {
              if (!controller.signal.aborted && epoch.current === serial) setError(errorText(error));
            } finally { if (epoch.current === serial) setPending(null); }
          }
          const liveCandidates = liveIds.map(id => catalog.byId[id] || { id });
          const options = list => [h('option', { value: '', key: '' }, t('choose')),
            ...list.map(row => h('option', { value: row.id, key: row.id },
              `${row.title || row.displayTitle || row.id} · ${t((statuses.get(row.id)?.running ?? row.busy ?? row.running) ? 'busy' : 'idle')}`))];
          return h('main', { className: 'bbg' }, h('style', null, css), h('div', { className: 'bbg-wrap' },
            h('header', null, h('div', { className: 'bbg-row', style: { justifyContent: 'space-between' } },
              h('h1', null, t('title')), h(Button, { onClick: () => ctx.layout.selectPanel(null) }, t('back'))),
            h('p', { className: 'bbg-muted' }, t('summary'))),
            h('section', { className: 'bbg-card' },
              h('label', null, t('caller'), h('select', { value: caller, disabled: !!pending || savingConfig,
                onChange: e => { preferredCaller = e.target.value || null; setCaller(e.target.value); } }, ...options(liveCandidates))),
              !caller && h('p', { role: 'status', className: 'bbg-warning' }, t('noSession')),
              h('div', { className: 'bbg-row', style: { marginTop: 12 } }, h(Button, {
                disabled: !!pending || savingConfig, onClick: refresh,
              }, t('refresh')))),
            config && h('section', { className: 'bbg-card' }, h(BudgetEditor, {
              key: caller, value: config, disabled: !!pending, onSave: async patch => {
                if (pending) throw new Error(t('working'));
                epoch.current++; active.current?.abort();
                setSavingConfig(true); setPlan(null); setReport(null);
                try {
                  const saved = await command(caller, { action: 'save', patch }, t);
                  setConfig(saved); setPlan(null); setReport(null);
                } finally { setSavingConfig(false); }
              },
            })),
            h('section', { className: 'bbg-card' }, h('label', null, t('session'), h('select', {
              value: target, disabled: !caller || !!pending || savingConfig, onChange: e => {
                setTarget(e.target.value); setPlan(null); setReport(null); setError(null); setNotice(null);
              },
            }, ...options(sessions))), h('p', { className: 'bbg-muted' }, t('idleHint')),
            h('div', { className: 'bbg-row' },
              ...[['check', false, 'check'], ['preview', false, 'preview'], ['preview', true, 'aggressive']].map(([action, aggressive, label]) =>
                h(Button, { key: label, disabled: !caller || !selected || !!pending || savingConfig,
                  onClick: () => run(action, aggressive) }, t(label)))),
            pending && h('p', { role: 'status', 'aria-live': 'polite' }, t('working')),
            error && h('p', { role: 'alert', className: 'bbg-error' }, error),
            notice && h('p', { role: 'status', className: 'bbg-success' }, notice)),
            report && h('section', { className: 'bbg-card' }, h('p', { className: 'bbg-muted' }, t('estimate')),
              h(Report, { report, title: t('current') }),
              report.lastRequest ? h('details', null, h('summary', null, t('last')),
                h(Report, { report: report.lastRequest, title: t('last') }))
                : h('p', { className: 'bbg-muted' }, t('noLast'))),
            plan && h('section', { className: 'bbg-card', 'aria-label': t('plan') }, h('h2', null, t('plan')),
              h('p', { className: 'bbg-muted' }, t('estimate')),
              h('dl', null, ...[
                ['selected', plan.selectedCount], ['kept', plan.keptCount], ['freed', bytes(plan.estimatedFreedBytes)],
                ['after', bytes(plan.estimatedTotalAfterBytes)], ['expiry', new Date(plan.expiresAt).toLocaleString()],
              ].flatMap(([key, value]) => [h('dt', { key: key + '-label' }, t(key)), h('dd', { key }, value)])),
              plan.totalBudgetMayRemainExceeded && h('p', { className: 'bbg-warning' }, t('remaining')),
              plan.remainingImageBudgetExceeded && h('p', { className: 'bbg-warning' }, t('remainingImages')),
              expired && h('p', { role: 'status', className: 'bbg-warning' }, t('expired')),
              !plan.selectedCount && h('p', null, t('emptyPlan')),
              h('p', null, t('confirmNote')),
              h('div', { className: 'bbg-row' }, h(Button, {
                className: 'bbg-primary', disabled: !!pending || busy || expired || !plan.token || !plan.selectedCount,
                onClick: () => run('apply'),
              }, t('confirm')), h(Button, { onClick: () => setPlan(null), disabled: !!pending }, t('cancel'))),
              busy && h('p', { className: 'bbg-warning' }, t('busy') + ' · ' + t('idleHint')))));
        }
        let PageBoundary;
        function ManagedPage(props) {
          PageBoundary ??= class extends React.Component {
            constructor(props) { super(props); this.state = { error: null }; }
            static getDerivedStateFromError(error) { return { error: errorText(error) }; }
            render() {
              if (this.state.error === null) return this.props.children;
              return h('main', { className: 'bbg' }, h('style', null, css),
                h('div', { className: 'bbg-wrap' },
                  h('h1', null, '请求体探测与减负 · dsh-request-body-guard'),
                  h('section', { className: 'bbg-card', role: 'alert' },
                    h('h2', null, '页面加载失败 / Page failed to load'),
                    h('p', { className: 'bbg-error' }, this.state.error),
                    h('p', null, '请反馈此错误以便定位。/ Share this error to help diagnose the failure.'),
                    h(Button, { onClick: () => ctx.layout.selectPanel(null) }, '返回会话 / Back to conversation'))));
            }
          };
          return h(PageBoundary, null, h(Page, props));
        }
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PAGE }, ManagedPage));
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist', id: PAGE, order: 50,
          label: () => ctx.locale.resolveText({ zh: copy.zh.title, en: copy.en.title }),
        }, PanelIcon));
        ctx.slots.inject('plugins.row.config', () => ctx.slots.register({
          name: 'plugins.row.config', key: CONFIG_KEY,
        }, Config));
      },
    };
  },
});
