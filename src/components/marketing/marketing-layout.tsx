"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/features", label: "Product" },
  { href: "/for-professors", label: "For Professors" },
  { href: "/for-students", label: "For Students" },
  { href: "/pricing", label: "Pricing" },
  { href: "/security", label: "Security" },
];

export function MarketingLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <header className="border-b border-border/60 sticky top-0 z-50 bg-background/80 backdrop-blur-lg">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5 shrink-0 group">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-teal-400 to-blue-500 flex items-center justify-center shadow-md shadow-teal-500/25 transition-transform group-hover:scale-105">
              <span className="text-white text-base font-bold tracking-tight">
                M
              </span>
            </div>
            <div className="hidden sm:block leading-none">
              <div className="text-lg font-bold tracking-tight">MasterAlp</div>
              <div className="text-[10px] text-muted-foreground mt-0.5">
                Adaptive Learning Platform
              </div>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-0.5">
            {NAV_ITEMS.map((item) => {
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "px-3 py-1.5 rounded-full text-sm font-medium transition-colors",
                    isActive
                      ? "text-foreground bg-muted"
                      : "text-muted-foreground hover:text-foreground hover:bg-muted/50",
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <Link
              href="/login"
              className={cn(
                buttonVariants({ variant: "ghost", size: "sm" }),
                "hidden sm:inline-flex",
              )}
            >
              Log in
            </Link>
            <Link
              href="/register"
              className={cn(
                buttonVariants({ size: "sm" }),
                "brand-gradient border-0 shadow-md shadow-teal-500/20",
              )}
            >
              Get Started
            </Link>
          </div>
        </div>

        {/* Mobile nav */}
        <nav className="md:hidden border-t border-border/60 overflow-x-auto">
          <div className="max-w-7xl mx-auto px-6 flex items-center gap-1 py-2">
            {NAV_ITEMS.map((item) => {
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap transition-colors",
                    isActive
                      ? "text-foreground bg-muted"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>
        </nav>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-border/60 bg-muted/20 mt-16">
        <div className="max-w-7xl mx-auto px-6 py-14">
          <div className="grid grid-cols-2 md:grid-cols-5 gap-10 mb-12">
            <div className="col-span-2">
              <Link href="/" className="inline-flex items-center gap-2.5 mb-3">
                <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-teal-400 to-blue-500 flex items-center justify-center shadow-md shadow-teal-500/25">
                  <span className="text-white text-base font-bold">M</span>
                </div>
                <span className="text-lg font-bold tracking-tight">
                  MasterAlp
                </span>
              </Link>
              <p className="text-xs text-muted-foreground leading-relaxed max-w-xs">
                The adaptive learning platform that understands you,
                personalizes your path, and helps you achieve true mastery.
              </p>
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-wider mb-3">
                Product
              </p>
              <ul className="space-y-2">
                <FooterLink href="/features">Features</FooterLink>
                <FooterLink href="/pricing">Pricing</FooterLink>
                <FooterLink href="/security">Security</FooterLink>
                <FooterLink href="/contact">Contact sales</FooterLink>
              </ul>
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-wider mb-3">
                Audience
              </p>
              <ul className="space-y-2">
                <FooterLink href="/for-professors">For professors</FooterLink>
                <FooterLink href="/for-students">For students</FooterLink>
              </ul>
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-wider mb-3">
                Account
              </p>
              <ul className="space-y-2">
                <FooterLink href="/login">Sign in</FooterLink>
                <FooterLink href="/register">Create account</FooterLink>
              </ul>
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-wider mb-3">
                Legal
              </p>
              <ul className="space-y-2">
                <FooterLink href="/privacy">Privacy policy</FooterLink>
                <FooterLink href="/terms">Terms of service</FooterLink>
                <FooterLink href="/security">
                  Security &amp; data practices
                </FooterLink>
              </ul>
            </div>
          </div>

          <div className="pt-8 border-t border-border/60 flex flex-col sm:flex-row items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">
              &copy; {new Date().getFullYear()} MasterAlp. Adaptive learning for
              higher education.
            </p>
            <div className="flex items-center gap-4 text-xs text-muted-foreground">
              <span>Built with FERPA principles in mind</span>
              <span className="hidden sm:inline">•</span>
              <Link
                href="/security"
                className="hidden sm:inline hover:text-foreground transition-colors"
              >
                Security &amp; data practices
              </Link>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}

function FooterLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <li>
      <Link
        href={href}
        className="text-xs text-muted-foreground hover:text-foreground transition-colors"
      >
        {children}
      </Link>
    </li>
  );
}
