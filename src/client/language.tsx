import React, { useState, useSyncExternalStore } from 'react'
import { currentLocale, languagePreference, localeSnapshot, setLanguagePreference, subscribeLocale, t, translatedDiagnostic, type LocalePreference } from './i18n.js'

import { localizeResponseProblem } from './api-response.js'

export function LanguageControl({ compact = false }: { compact?: boolean }): React.ReactElement {
  useSyncExternalStore(subscribeLocale, localeSnapshot, localeSnapshot)
  return <label className={`ac-language${compact ? ' compact' : ''}`} title={t('语言设置只影响界面，不修改应用或记录。')}>
    <span className={compact ? 'ac-sr' : ''}>{t('界面语言')}</span>
    <select aria-label={t('界面语言')} value={languagePreference()} onChange={event => setLanguagePreference(event.target.value as LocalePreference)}>
      <option value="auto">{t(compact ? '自动' : '跟随系统')}</option><option value="zh-CN">中文</option><option value="en">English</option>
    </select>
  </label>
}

/** A known first line followed by the service's own words, which are shown as written. */
const SERVICE_SAID = /^([^\n]+)\n模型服务返回：([\s\S]+)$/

export function Diagnostic({ text }: { text?: string }): React.ReactElement | null {
  const [expanded, setExpanded] = useState(false)
  if (!text) return null
  const said = SERVICE_SAID.exec(text)
  const lead = said ? translatedDiagnostic(said[1]!) : undefined
  if (said && lead !== undefined) return <span>{lead}{t(' 模型服务返回：')}<code className="ac-service-said">{said[2]}</code></span>
  const translated = localizeResponseProblem(text) ?? translatedDiagnostic(text)
  if (translated !== undefined) return <span>{translated}</span>
  return <span className="ac-diagnostic" lang={currentLocale()}>
    <span>{t('查看原始诊断以了解详情。')}</span>{' '}
    <button type="button" className="ac-text-btn" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>{t('原始诊断')}</button>
    <span className="ac-original-diagnostic" hidden={!expanded} lang="zh-CN">{text}</span>
  </span>
}
