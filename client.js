window.__ModuleLoader__.load({
  id: 'dsh-directory-opus',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'settings.directoryOpus'
    const ENTRY_ID = 'directory-opus-links'

    const EN = {
      nav: 'Directory Opus',
      title: 'Directory Opus file links',
      lead: 'Choose which file manager DSH uses on Windows for “Show in folder” and opening directories.',
      toggle: 'Use Directory Opus for file links',
      toggleDescription: 'When on, DSH sends file-manager actions to Directory Opus instead of Explorer.',
      statusLoading: 'Reading the current setting…',
      statusUnavailable: 'This setting is unavailable. Make sure the plugin is enabled and running.',
      statusOn: 'On — Directory Opus handles file-manager actions.',
      statusOff: 'Off — DSH uses the default Windows file manager.',
      readOnly: 'This configuration is read-only, so the switch cannot be changed.',
      saveError: 'Could not save the setting. Try again.',
      behaviorTitle: 'What changes',
      reveal: '“Show in folder” opens Directory Opus with the file selected.',
      directory: 'Opening a folder or workspace uses Directory Opus.',
      applications: 'Opening a file with an associated app, or choosing “Open with”, is unchanged.',
      requirement: 'Directory Opus must be installed on Windows. If it is not detected, turn the switch off to restore the default behavior.',
    }

    const ZH = {
      nav: 'Directory Opus',
      title: 'Directory Opus 文件链接',
      lead: '选择 Windows 上 DSH 执行「在文件夹中显示」和打开目录时使用的文件管理器。',
      toggle: '使用 Directory Opus 处理文件链接',
      toggleDescription: '开启后，DSH 会将文件管理器相关操作交给 Directory Opus，而不是资源管理器。',
      statusLoading: '正在读取当前设置…',
      statusUnavailable: '暂时无法读取该设置。请确认插件已启用并正在运行。',
      statusOn: '已开启 — 文件管理器相关操作由 Directory Opus 处理。',
      statusOff: '已关闭 — 使用 Windows 默认文件管理器。',
      readOnly: '此配置为只读，无法切换开关。',
      saveError: '保存设置失败，请重试。',
      behaviorTitle: '行为说明',
      reveal: '「在文件夹中显示」会在 Directory Opus 中定位并选中该文件。',
      directory: '打开文件夹或工作区时使用 Directory Opus。',
      applications: '按关联程序打开文件，或在「打开方式」中选择应用，不受影响。',
      requirement: '开启需要 Windows 上已安装 Directory Opus。如果未检测到它，请关闭开关以恢复系统默认行为。',
    }

    const CSS = [
      '.dol-page{display:flex;flex-direction:column;gap:24px;width:100%;min-width:0;padding:8px 0;color:var(--dsw-alias-label-primary)}',
      '.dol-title{margin:0 0 -8px;font-size:18px;line-height:28px;font-weight:500}',
      '.dol-lead{margin:0;max-width:640px;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:22px}',
      '.dol-card{min-width:0;padding:0 16px;border:0.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-xl,12px);background:var(--dsw-alias-bg-layer-1)}',
      '.dol-row{display:flex;align-items:flex-start;justify-content:space-between;gap:24px;padding:16px 0}',
      '.dol-copy{flex:1 1 auto;min-width:0}',
      '.dol-label{font-size:14px;line-height:20px;overflow-wrap:anywhere}',
      '.dol-desc{margin-top:4px;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;overflow-wrap:anywhere}',
      '.dol-switch{box-sizing:border-box;position:relative;flex:0 0 auto;width:36px;height:20px;padding:2px;border:0;border-radius:999px;background:var(--dsw-alias-border-l2);cursor:pointer;transition:background 120ms ease}',
      '.dol-switch[aria-checked="true"]{background:var(--dsw-alias-brand-primary)}',
      '.dol-switch:disabled{cursor:default;opacity:.5}',
      '.dol-switch:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}',
      '.dol-thumb{display:block;width:16px;height:16px;border-radius:50%;background:var(--dsw-alias-bg-base);transition:transform 120ms ease}',
      '.dol-switch[aria-checked="true"] .dol-thumb{transform:translateX(16px)}',
      '.dol-status{display:flex;align-items:flex-start;gap:8px;padding:12px 0;border-top:0.5px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}',
      '.dol-dot{flex:0 0 auto;width:6px;height:6px;margin-top:6px;border-radius:50%;background:var(--dsw-alias-state-idle-primary)}',
      '.dol-dot[data-on="true"]{background:var(--dsw-alias-state-success-primary)}',
      '.dol-error{margin:0 0 12px;color:var(--dsw-alias-state-error-primary);font-size:12px;line-height:18px}',
      '.dol-limit{margin:-8px 0 0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}',
      '.dol-help{display:flex;flex-direction:column;gap:10px;min-width:0}',
      '.dol-subtitle{margin:0;font-size:13px;line-height:22px;font-weight:500}',
      '.dol-list{display:flex;flex-direction:column;gap:4px;margin:0;padding-left:18px;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}',
      '.dol-requirement{margin:0;max-width:640px;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}',
      '@media (prefers-reduced-motion: reduce){.dol-switch,.dol-thumb{transition:none}}',
    ].join('')

    function useForm(form) {
      const subscribe = React.useCallback(listener => form.subscribe(listener), [form])
      const getSnapshot = React.useCallback(() => form.getSnapshot(), [form])
      return React.useSyncExternalStore(subscribe, getSnapshot)
    }

    function OpusGlyph({ size = 18, active = false }) {
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 36 36',
        fill: 'none',
        'aria-hidden': 'true',
        focusable: 'false',
        style: { display: 'block', opacity: active ? 1 : 0.76 },
      },
      h('path', {
        d: 'M4.7 12.4A2.6 2.6 0 0 1 7.3 9.8h6.5c.72 0 1.4.29 1.9.8l2.1 2.1h10.9a2.6 2.6 0 0 1 2.6 2.6v10.5a2.6 2.6 0 0 1-2.6 2.6H7.3a2.6 2.6 0 0 1-2.6-2.6Z',
        stroke: 'currentColor',
        strokeWidth: 2.1,
        strokeLinejoin: 'round',
      }),
      h('path', {
        d: 'm15 23 7-7m0 0h-5.3m5.3 0v5.3',
        stroke: 'currentColor',
        strokeWidth: 2.3,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      }))
    }

    function OpusSettingsSection({ t, form }) {
      const snapshot = useForm(form)
      const [busy, setBusy] = React.useState(false)
      const [failed, setFailed] = React.useState(false)
      const id = React.useId()
      const descriptionId = `${id}-description`

      const ready = snapshot.status === 'ready'
      const enabled = ready && snapshot.value?.enabled === true
      const locked = !ready || snapshot.writable !== true
      const switchDisabled = busy || locked
      const statusKey = snapshot.status === 'loading'
        ? 'statusLoading'
        : snapshot.status === 'unavailable'
          ? 'statusUnavailable'
          : enabled ? 'statusOn' : 'statusOff'

      const change = React.useCallback((next) => {
        if (busy || snapshot.status !== 'ready' || snapshot.writable !== true) return
        setFailed(false)
        setBusy(true)
        Promise.resolve()
          .then(() => form.set('enabled', next))
          .then(accepted => { if (accepted !== true) setFailed(true) }, () => { setFailed(true) })
          .finally(() => { setBusy(false) })
      }, [busy, form, snapshot.status, snapshot.writable])

      return h(React.Fragment, null,
        h('style', null, CSS),
        h('div', { className: 'dol-page' },
          h('h2', { className: 'dol-title' }, t('title')),
          h('p', { className: 'dol-lead' }, t('lead')),
          h('section', { className: 'dol-card', 'aria-labelledby': `${id}-heading` },
            h('div', { className: 'dol-row' },
              h('div', { className: 'dol-copy' },
                h('div', { id: `${id}-heading`, className: 'dol-label' }, t('toggle')),
                h('div', { id: descriptionId, className: 'dol-desc' }, t('toggleDescription')),
              ),
              h('button', {
                type: 'button',
                role: 'switch',
                'aria-checked': enabled,
                'aria-label': t('toggle'),
                'aria-describedby': descriptionId,
                'aria-busy': busy,
                disabled: switchDisabled,
                className: 'dol-switch',
                onClick: () => { change(!enabled) },
              }, h('span', { className: 'dol-thumb' })),
            ),
            h('div', { className: 'dol-status', role: 'status', 'aria-live': 'polite' },
              h('span', { className: 'dol-dot', 'data-on': enabled, 'aria-hidden': 'true' }),
              h('span', null, t(statusKey)),
            ),
            failed && h('p', { className: 'dol-error', role: 'alert' }, t('saveError')),
          ),
          ready && !snapshot.writable && h('p', { className: 'dol-limit', role: 'status' }, t('readOnly')),
          h('section', { className: 'dol-help' },
            h('h3', { className: 'dol-subtitle' }, t('behaviorTitle')),
            h('ul', { className: 'dol-list' },
              h('li', null, t('reveal')),
              h('li', null, t('directory')),
              h('li', null, t('applications')),
            ),
            h('p', { className: 'dol-requirement' }, t('requirement')),
          ),
        ),
      )
    }

    return {
      inject: ['slots', 'locale', 'configForms'],
      apply(ctx) {
        ctx.effect(
          () => ctx.locale.register(NS, { en: EN, zh: ZH }),
          'directory-opus-links: locale dictionaries',
        )
        const t = ctx.locale.bind(NS)
        const form = ctx.configForms.get(ENTRY_ID)

        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: ENTRY_ID,
          order: 55,
          label: () => t('nav'),
          locale: NS,
          inject: () => ({ form }),
        }, OpusSettingsSection))

        ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
          name: 'settings.section.icon',
          id: ENTRY_ID,
          order: 55,
        }, OpusGlyph))
      },
    }
  },
})
