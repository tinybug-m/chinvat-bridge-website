import Image from "next/image";
import { CASE_STUDIES, type CaseStudy } from "@/data/case-studies";
import { Devices, Scene } from "./WorkFilm";
import { Phone } from "./Phone";
import { LoadRace } from "./LoadRace";
import { SiteTint } from "./SiteTint";
import { PROJECT_LOOKS, groundOf, shortName, statusOf } from "./looks";
import film from "./film.module.css";
import styles from "./case-film.module.css";

/*
 * A project's own page in the language of the homepage film: it opens on the same scene, and
 * scrolling turns the angled screen to face the reader until it fills the window. Then the idea in one
 * sentence, the measurements where there are any, close-ups in the same light, the phone, credits,
 * and the next project's scene. Everything stays on the project's own ground.
 */
export function CaseFilm({ study }: { study: CaseStudy }) {
  const look = PROJECT_LOOKS[study.slug];
  const next = CASE_STUDIES[(CASE_STUDIES.indexOf(study) + 1) % CASE_STUDIES.length];
  const scores = study.measures?.rows.filter((r) => r.label.includes("score")) ?? [];
  const credits = [
    [study.kind === "client" ? "Client" : "Concept", `${study.name}, ${study.client.charAt(0).toLowerCase()}${study.client.slice(1)}`.replace("london", "London")],
    ["Design and build", "Chinvat Bridge"],
    ["Made with", study.stack.join(", ")],
  ];

  return (
    <div className={styles.page} style={groundOf(study)}>
      <SiteTint study={study} />
      <div className={styles.run}>
        <header data-scene className={`${film.scene} ${styles.opening}`}>
          <Devices study={study} eager />
          <div className={`${film.words} ${styles.title}`}>
            <h1 className={film.name}>{shortName(study)}</h1>
            <p className={film.line}>{look.line}</p>
            {study.live ? (
              <a href={study.live.href} target="_blank" rel="noopener" className={film.link}>
                {study.live.label}
              </a>
            ) : null}
            <p className={film.status}>{statusOf(study)}</p>
          </div>
        </header>
      </div>

      <div className={styles.story}>
        <p>{look.story}</p>
      </div>

      {study.measures && study.before ? (
        <>
          <section className={styles.race}>
            <LoadRace before={study.before} after={study.after.mobile} seconds={{ before: 10, after: 2.9 }} />
          </section>
          <section className={styles.weight}>
            {/* Both squares to scale by area: 15.2 MB against 506 KB. */}
            <div role="img" aria-label="Two squares drawn to scale: the old homepage at 15.2 MB, and the new one at 506 KB, about thirty times smaller" className={styles.squares}>
              <span className={styles.old}>15.2 MB</span>
              <span className={styles.new} />
              <span className={styles.newLabel}>506 KB</span>
            </div>
            <div>
              <h2 className={styles.heading}>Thirty times lighter</h2>
              <p className={styles.body}>The large square is what the old homepage sent to a phone. The small one is the new homepage, at the same scale.</p>
              <table className={styles.scores}>
                <caption>Google Lighthouse scores, out of 100</caption>
                <thead>
                  <tr>
                    <td />
                    <th scope="col">Old</th>
                    <th scope="col">New</th>
                  </tr>
                </thead>
                <tbody>
                  {scores.map((r) => (
                    <tr key={r.label}>
                      <th scope="row">{r.label.replace(" score", "")}</th>
                      <td>{r.before}</td>
                      <td>{r.after}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className={styles.note}>Median of three runs. {study.measures.note}</p>
            </div>
          </section>
        </>
      ) : null}

      {look.details.map((d, i) => (
        <section key={d.src} className={styles.closeup} data-side={i % 2 ? "left" : "right"}>
          <div className={styles.plate} style={{ aspectRatio: `${d.width} / ${d.height}` }}>
            <Image src={d.src} alt={d.alt} fill sizes="(min-width: 1440px) 900px, (min-width: 1024px) 62vw, 94vw" className={styles.shot} />
          </div>
          <div>
            <h2 className={styles.heading}>{d.title}</h2>
            <p className={styles.body}>{d.body}</p>
          </div>
        </section>
      ))}

      <section aria-label="On a phone" className={styles.phones}>
        {[2, 1, 3].map((n, i) => (
          <Phone key={n} className={styles.handset} {...look.bar}>
              <Image src={`/work/film/${study.slug}-phone-${n}.jpg`} alt={i === 1 ? study.after.mobile.alt : ""} fill sizes="(min-width: 1024px) 340px, 50vw" className={film.still} />
          </Phone>
        ))}
      </section>

      {(study.kind === "client"
        ? [{ title: study.foundTitle, items: study.found }, { title: "How we did it", items: study.process }, { title: "What changed", items: study.changes }, ...(study.seo ? [study.seo] : [])]
        : [{ title: "What we designed", items: study.changes }]
      ).map((part) => (
        <section key={part.title} className={styles.notes}>
          <h2 className={styles.heading}>{part.title}</h2>
          <ul>
            {part.items.map((item) => (
              <li key={item.title}>
                <h3>{item.title}</h3>
                <p>{item.body}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <dl className={styles.credits}>
        {credits.map(([role, name]) => (
          <div key={role}>
            <dt>{role}</dt>
            <dd>{name}</dd>
          </div>
        ))}
      </dl>

      <section aria-label="Next project">
        <Scene study={next} action="Next project" />
      </section>
    </div>
  );
}
