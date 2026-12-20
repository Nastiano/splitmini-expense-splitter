import { useI18n, type Lang } from '../lib/i18n.ts'

const PORTFOLIO = 'https://nastiano.github.io'

/** The portfolio's frame, shared by all projects: who made it, which project, the way back. Always light, like browser chrome. */
export function FrameBar() {
  const { lang, m, setLang } = useI18n()
  const caseStudy = `${PORTFOLIO}${lang === 'es' ? '/es' : ''}/work/splitmini/`
  return (
    <div className="border-b border-frame-ink bg-frame font-frame text-[11px] font-semibold tracking-[0.06em] text-frame-ink uppercase">
      <div className="mx-auto flex h-10 max-w-[1280px] items-center gap-2.5 px-4 whitespace-nowrap sm:gap-5 sm:px-6">
        <a href={`${PORTFOLIO}${lang === 'es' ? '/es/' : '/'}`} className="min-w-0 truncate font-extrabold hover:underline">
          Ignacio Hormazabal
        </a>
        <span className="hidden opacity-60 sm:inline">{m.frame.project}</span>
        <a href={caseStudy} className="ml-auto underline-offset-2 hover:underline">
          {m.frame.back}
        </a>
        <span className="border border-frame-ink px-1.5 py-0.5">{m.frame.demo}</span>
        <fieldset className="flex items-center gap-1">
          <legend className="sr-only">{m.frame.language}</legend>
          {(['en', 'es'] as Lang[]).map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => setLang(code)}
              aria-pressed={lang === code}
              className={`grid h-7 min-w-7 place-items-center px-1 ${lang === code ? 'underline underline-offset-4' : 'opacity-60'}`}
            >
              {code.toUpperCase()}
            </button>
          ))}
        </fieldset>
      </div>
    </div>
  )
}
