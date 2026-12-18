// A section owns its steps. Playback, picking, and voicing rows share the flattened order.
class Arrangement {
  constructor(sections = [{ name: '', steps: [] }]) {
    this.sections = sections;
    this.index = 0;
  }

  get current() {
    return this.sections[this.index];
  }

  get start() {
    return this.sections.slice(0, this.index).reduce((n, section) => n + section.steps.length, 0);
  }

  get named() {
    return !!this.sections[0].name;
  }

  locate(offset) {
    for (const section of this.sections) {
      if (offset < section.steps.length) {
        return { section, offset };
      }
      offset -= section.steps.length;
    }
  }

  // An insertion beside a step belongs to that step's section, even at a boundary.
  place(step, appendTo, anchor, before = false) {
    let start = 0;
    for (const section of this.sections) {
      const index = anchor ? section.steps.indexOf(anchor) : section.steps.length;
      if (anchor ? index >= 0 : section === appendTo) {
        const offset = index + Number(!!anchor && !before);
        section.steps.splice(offset, 0, step);
        return start + offset;
      }
      start += section.steps.length;
    }
  }

  moveStep(from, to) {
    const source = this.locate(from);
    const target = this.locate(to);
    const [step] = source.section.steps.splice(source.offset, 1);
    // Removing a step in an earlier section also moves the target section one place left.
    const after = from < to && source.section !== target.section;
    target.section.steps.splice(target.offset + Number(after), 0, step);
  }

  insert(name, steps = []) {
    this.index++;
    this.sections.splice(this.index, 0, { name, steps });
  }

  move(to) {
    const [section] = this.sections.splice(this.index, 1);
    this.sections.splice(to, 0, section);
    this.index = to;
  }

  remove() {
    this.sections.splice(this.index, 1);
    this.index = Math.min(this.index, this.sections.length - 1);
  }

  copy(selection) {
    return structuredClone(selection.length ? { steps: selection.map((i) => this.current.steps[i]) } : this.current);
  }

  paste(clip, after) {
    const copy = structuredClone(clip);
    if (copy.name) {
      this.insert(copy.name, copy.steps);
      if (copy.preset) {
        this.current.preset = copy.preset;
      }
    } else {
      this.current.steps.splice(after === undefined ? this.current.steps.length : after + 1, 0, ...copy.steps);
    }
  }

  // Explicit lengths preserve empty sections and consecutive repeats with the same name.
  layout() {
    return this.sections.map(({ name, steps }) => ({ name, length: steps.length }));
  }

  static restore(song, entries) {
    if (song.sections) {
      let end = 0;
      return new Arrangement(
        song.sections.map(({ name, length }) => {
          const start = end;
          end += length;
          return { name, steps: entries.slice(start, end) };
        })
      );
    }
    // Catalogue songs and older saves label individual steps.
    const sections = [];
    song.steps.forEach((step, i) => {
      const name = step.section?.trim() || '';
      if (sections.at(-1)?.name !== name) {
        sections.push({ name, steps: [] });
      }
      sections.at(-1).steps.push(entries[i]);
    });
    if (sections.length > 1) {
      sections.forEach((section, i) => {
        if (!section.name) {
          section.preset = i + 1;
          section.name = 'Section ' + section.preset;
        }
      });
    }
    return new Arrangement(sections);
  }
}

function validSections(sections, steps) {
  if (!Array.isArray(sections) || !sections.length) {
    return false;
  }
  let index = 0;
  for (const part of sections) {
    if (
      typeof part?.name !== 'string' ||
      !part.name.trim() ||
      part.name.length > 48 ||
      !Number.isInteger(part.length) ||
      part.length < 0 ||
      index + part.length > steps.length
    ) {
      return false;
    }
    for (let i = 0; i < part.length; i++) {
      if (steps[index++].section !== part.name) {
        return false;
      }
    }
  }
  return index === steps.length;
}
