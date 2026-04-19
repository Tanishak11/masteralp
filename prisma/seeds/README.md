# Flag-gated seeds

Seeds here are **not** loaded by the default `npm run db:seed`. They run only
when explicit env flags are set, so they can't accidentally pollute shared
databases.

## Available seeds

| Env flag                   | Loader                                   | Purpose                                                |
|----------------------------|------------------------------------------|--------------------------------------------------------|
| `SEED_CS47_SYLLABUS=true`  | [`cs47-syllabus.json`](./cs47-syllabus.json) | Seeds the CS 47 pilot course with a 15-week syllabus skeleton. |

## CS 47 syllabus

The shape of [`cs47-syllabus.json`](./cs47-syllabus.json) matches the
`ParsedSyllabus` DTO from `src/lib/types/syllabus.ts`, so the loader calls
`linkSyllabusEntitiesToCourse` + `materializeSyllabus` directly and **skips
the LLM**. This is intentional — the pilot content should be deterministic.

**Placeholder warning.** The current JSON contains a generic 15-week
intro-CS skeleton (variables → conditionals → loops → functions → arrays
→ strings → recursion → classes → inheritance → ADTs → stacks/queues →
trees → BSTs → hashing → review/final). **This must be replaced with
Prof. Paravastu's actual CS 47 content before the pilot seeds run.** The
file's top-level `_placeholderWarning` field flags this in-band so anyone
inspecting the data sees the notice.

### Prerequisites for the CS 47 seed

The loader looks up the course by `code = "CS 47"` and the professor by
their email address. It fails loudly (with a helpful message) if either
is missing. Run the main seed first to create the demo university and
professor, then register/create a course with `code = "CS 47"` and set
`SEED_CS47_SYLLABUS=true SEED_CS47_PROFESSOR_EMAIL=paravastu@…` on the
seed invocation.
