import { Link } from "@/i18n/navigation";
import { getI18n } from "@/i18n/server";
import { fmt } from "@/i18n/format";
import { LanguageSwitcher } from "@/components/layout/LanguageSwitcher";
import { ArrowUpRight } from "lucide-react";
import { CITY_PAGES, localizeCity } from "@/lib/cities";
import { ContactDialog } from "@/components/contact/ContactDialog";

export async function Footer() {
  const { t } = await getI18n();
  const f = t.footer;
  const columns = [
    {
      title: f.find,
      links: [
        { href: "/gpus?category=GPU", label: f.gpus },
        { href: "/gpus?category=SERVER", label: f.gpuServers },
        { href: "/gpus?category=MEMORY", label: f.memory },
        { href: "/gpus", label: f.allHardware },
        { href: "/compute/gpu-cloud", label: f.gpuCloudPricing },
        { href: "/compute/inference", label: f.inferencePricing },
      ],
    },
    {
      title: f.byCity,
      links: [
        ...CITY_PAGES.map((city) => ({ href: `/${city.slug}`, label: localizeCity(city, t).name })),
        { href: "/gpus-by-city", label: f.allCities },
      ],
    },
    {
      title: f.sellAndRequest,
      links: [
        { href: "/sell", label: f.sellYourHardware },
        { href: "/request", label: f.requestHardware },
        { href: "/dashboard", label: f.manageListings },
        { href: "/advertise", label: f.advertise },
      ],
    },
    {
      title: f.account,
      links: [
        { href: "/sign-in", label: f.signIn },
        { href: "/sign-up", label: f.createAccount },
        { href: "/dashboard", label: f.dashboard },
        { href: "/advertise/campaigns", label: f.yourAds },
      ],
    },
  ];

  return (
    <footer data-nav="dark" className="dark relative mt-auto overflow-hidden bg-background text-foreground">
      <div className="bg-noise pointer-events-none absolute inset-0" />
      <div className="container relative mx-auto px-4 pt-20 pb-10 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-12 md:grid-cols-12">
          <div className="md:col-span-4">
            <img src="/gpu-dealer-logo-white.svg" alt="GPUDealer" className="mb-6 h-7 w-auto" />
            <p className="max-w-sm font-display text-3xl leading-tight text-foreground">
              {f.tagline}
            </p>
            <Link
              href="/request"
              className="group mt-8 inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
            >
              {f.cantFind}
              <ArrowUpRight className="h-4 w-4 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
            </Link>
            <ContactDialog>
              <button
                type="button"
                className="group mt-3 flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
              >
                {f.contactUs}
                <ArrowUpRight className="h-4 w-4 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
              </button>
            </ContactDialog>
          </div>

          {columns.map((column, i) => (
            <div key={column.title} className={i === 0 ? "md:col-span-2 md:col-start-5" : "md:col-span-2"}>
              <h4 className="mb-4 font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground">{column.title}</h4>
              <ul className="space-y-2.5 text-sm">
                {column.links.map((link) => (
                  <li key={link.label}>
                    <Link href={link.href} className="text-foreground/80 transition-colors hover:text-foreground">
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* Oversized wordmark — sits behind the legal row like a watermark */}
        <p
          aria-hidden="true"
          className="pointer-events-none mt-16 select-none bg-linear-to-b from-foreground/[0.14] to-transparent bg-clip-text text-center font-display text-[clamp(4rem,17vw,15rem)] leading-[0.8] tracking-[-0.03em] text-transparent"
        >
          GPUDealer
        </p>

        <div className="mt-6 flex flex-col items-center justify-between gap-4 border-t border-border pt-8 md:flex-row">
          <div className="flex flex-col items-center gap-3 md:flex-row md:gap-6">
            <p className="text-xs text-muted-foreground">{fmt(f.rights, { year: new Date().getFullYear() })}</p>
            <Link href="/return-policy" className="text-xs text-muted-foreground transition-colors hover:text-foreground">
              {f.returnPolicy}
            </Link>
            <Link href="/privacy" className="text-xs text-muted-foreground transition-colors hover:text-foreground">
              {f.privacyPolicy}
            </Link>
            <Link href="/terms" className="text-xs text-muted-foreground transition-colors hover:text-foreground">
              {f.termsOfService}
            </Link>
            <LanguageSwitcher />
          </div>
          <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground">{f.motto}</p>
        </div>
      </div>
    </footer>
  );
}
