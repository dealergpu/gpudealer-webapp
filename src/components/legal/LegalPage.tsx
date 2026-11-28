import { Link } from "@/i18n/navigation";
import { getI18n } from "@/i18n/server";
import { localizePath } from "@/i18n/config";
import { fmt } from "@/i18n/format";
import type { Messages } from "@/i18n/messages";
import { PageHeader } from "@/components/layout/PageHeader";
import { CONTACT_EMAILS, LEGAL_ENTITY } from "@/lib/site";

type LegalCopy = Messages["privacyPolicy"] | Messages["termsOfService"];

const RELATED = [
  { path: "/privacy", key: "privacyPolicy" },
  { path: "/terms", key: "termsOfService" },
  { path: "/return-policy", key: "returnPolicy" },
] as const;

const linkClass = "text-foreground underline underline-offset-4 hover:no-underline";

/**
 * Shared layout for the long-form legal pages (Privacy Policy, Terms of
 * Service): masthead, table of contents, numbered sections and a contact
 * block naming the operating company.
 */
export async function LegalPage({ path, copy }: { path: "/privacy" | "/terms"; copy: LegalCopy }) {
  const { t } = await getI18n();
  const l = t.legal;

  return (
    <>
      <PageHeader eyebrow={l.eyebrow} title={<>{copy.titleStart} <em>{copy.titleEm}</em></>} description={copy.description} />

      <section className="container mx-auto px-4 py-14 sm:px-6 lg:px-8">
        <div className="max-w-3xl">
          <p className="mb-6 font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
            {fmt(l.lastUpdated, { date: l.lastUpdatedDate })}
          </p>

          {l.translationNote && (
            <p className="mb-10 border-l-2 border-border pl-4 text-sm text-muted-foreground">
              {l.translationNote}{" "}
              <a href={localizePath(path, "en")} hrefLang="en" className={linkClass}>
                English
              </a>
            </p>
          )}

          <nav aria-labelledby="legal-toc" className="mb-12 rounded-lg border border-border p-5">
            <h2 id="legal-toc" className="mb-3 font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
              {l.onThisPage}
            </h2>
            <ol className="grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
              {copy.sections.map((section, i) => (
                <li key={section.id}>
                  <a href={`#${section.id}`} className="text-foreground/80 transition-colors hover:text-foreground">
                    <span className="mr-2 font-mono text-xs text-muted-foreground">{i + 1}.</span>
                    {section.heading}
                  </a>
                </li>
              ))}
              <li>
                <a href="#contact" className="text-foreground/80 transition-colors hover:text-foreground">
                  <span className="mr-2 font-mono text-xs text-muted-foreground">{copy.sections.length + 1}.</span>
                  {l.contactHeading}
                </a>
              </li>
            </ol>
          </nav>

          <div className="space-y-10">
            {copy.sections.map((section, i) => (
              <section key={section.id} id={section.id} aria-labelledby={`${section.id}-heading`} className="scroll-mt-24">
                <h2 id={`${section.id}-heading`} className="mb-3 font-display text-3xl leading-tight tracking-[-0.01em]">
                  <span className="mr-3 font-mono text-base text-muted-foreground">{i + 1}.</span>
                  {section.heading}
                </h2>
                <div className="space-y-3 text-muted-foreground">
                  {section.body.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
                  {section.items.length > 0 && (
                    <ul className="list-disc space-y-2 pl-5">
                      {section.items.map((item) => <li key={item}>{item}</li>)}
                    </ul>
                  )}
                  {section.after.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
                </div>
              </section>
            ))}

            <section id="contact" aria-labelledby="contact-heading" className="scroll-mt-24">
              <h2 id="contact-heading" className="mb-3 font-display text-3xl leading-tight tracking-[-0.01em]">
                <span className="mr-3 font-mono text-base text-muted-foreground">{copy.sections.length + 1}.</span>
                {l.contactHeading}
              </h2>
              <div className="space-y-3 text-muted-foreground">
                <p>{copy.contactBody}</p>
                <address className="not-italic">
                  {l.operatedBy}{" "}
                  <span className="text-foreground">{LEGAL_ENTITY}</span>
                  <br />
                  {l.location}
                </address>
                <p>
                  {l.emailUs}{" "}
                  <a href={`mailto:${CONTACT_EMAILS[0]}`} className={linkClass}>{CONTACT_EMAILS[0]}</a>{" "}
                  {l.or}{" "}
                  <a href={`mailto:${CONTACT_EMAILS[1]}`} className={linkClass}>{CONTACT_EMAILS[1]}</a>
                </p>
              </div>
            </section>

            <div className="border-t border-border pt-8">
              <h2 className="mb-3 font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground">{l.related}</h2>
              <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
                {RELATED.filter((item) => item.path !== path).map((item) => (
                  <li key={item.path}>
                    <Link href={item.path} className={linkClass}>{l[item.key]}</Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
