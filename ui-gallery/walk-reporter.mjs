// What Playwright's own reporters do not say, for those who read a run of the press tests by its lines: bin/check (what the
// time left), bin/ui-gallery-nightly (the faults and their count) and bin/press-walk --list (what each screen's last run tried).
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { stripVTControlCharacters } from 'node:util';

const saidOf = (error) => stripVTControlCharacters(error.message ?? String(error.value)).split('\n').map((line) => line.trim()).filter(Boolean).slice(0, 8).join(' ');

export default class {
  #results = [];
  #late = [];

  printsToStdio() { return false; }

  onTestEnd(test, result) {
    const [screen, name] = test.titlePath().slice(-2);
    const width = test.parent.project().name;
    if (result.status === 'skipped') { this.#late.push(`${screen} ${width} ${name}`); return; }
    const said = (type) => result.annotations.findLast((each) => each.type === type)?.description;
    this.#results.push({ screen, width, name, kind: said('kind'), on: said('on'), pressed: JSON.parse(said('pressed') ?? '[]'), opened: said('pressed') !== undefined, ok: test.ok(), errors: result.errors.map(saidOf), trace: result.attachments.find((each) => each.name === 'trace')?.path });
  }

  onEnd() {
    const faults = this.#results.filter((each) => !each.ok);
    for (const { screen, width, name, errors, trace } of faults) console.log(`FAULT ${screen} ${width} ${name}\n        ${errors.join('\n        ')}\n        its trace: ${trace ?? 'none'}`);
    const { PRESS_WALK_TRIED: tried, PRESS_WALK_UNTIL: until } = process.env;
    if (tried && !until) {
      mkdirSync(tried, { recursive: true });
      for (const [screen, results] of Map.groupBy(this.#results, (each) => each.screen)) writeFileSync(path.join(tried, `${screen}.json`), JSON.stringify({ at: new Date().toISOString(), results }));
    }
    if (this.#late.length > 0) console.log(`The time was up before ${this.#late.length} of them, which the nightly walk takes: ${this.#late.sort().join('; ')}`);
    // A run whose browser never opened a page says no count: the nightly run then walks again the next night.
    if (this.#results.some((each) => each.opened)) console.log(`${this.#results.length} results, ${faults.length} with a fault: ${path.join(process.env.PRESS_WALK_OUT ?? '.', 'report')}`);
    if (this.#late.length > 0 && this.#results.length === 0) { console.log('FAULT the time was up before the first of them'); return { status: 'failed' }; }
  }
}
