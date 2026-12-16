import { Container } from "@/components/system/Container";
import { TEAM } from "@/data/team";
import styles from "./team.module.css";

/** Everyone at Chinvat Bridge, one hairline row each, the name at display size. */
export function Team() {
  return (
    <section aria-labelledby="team-title" className="pb-section">
      <Container>
        <h2 id="team-title" className="text-small font-medium text-ink-muted">
          The team
        </h2>
        <ul className="mt-5 border-b border-line">
          {TEAM.map(({ name, job, role, note, profile }) => (
            <li
              key={name}
              className="grid grid-cols-1 gap-y-4 border-t border-line py-8 lg:grid-cols-12 lg:items-baseline lg:gap-x-6 lg:py-12"
            >
              <h3 className="font-display text-title font-medium text-balance text-ink [font-stretch:100%] lg:col-span-8 lg:[font-stretch:112%]">
                <span className={styles.name}>{name}</span>
              </h3>
              <div className="lg:col-span-4">
                <p className="text-lede font-semibold text-balance text-ink">{job}</p>
                {role ? <p className="mt-1 text-small text-ink-muted">{role}</p> : null}
                {note ? <p className="mt-3 max-w-[40ch] text-body text-pretty text-ink-soft">{note}</p> : null}
                {profile ? (
                  <a
                    href={profile.href}
                    target="_blank"
                    rel="noopener"
                    className="mt-1 inline-flex min-h-11 items-center text-small text-cobalt-700 underline decoration-cobalt-700/35 underline-offset-[0.22em] transition-[text-decoration-color] hover:decoration-cobalt-700 motion-reduce:transition-none"
                  >
                    {profile.label}
                    <span className="sr-only">: {name} (opens in a new tab)</span>
                  </a>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}
