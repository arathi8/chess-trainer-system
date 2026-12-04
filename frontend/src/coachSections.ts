// The sections of a coach text written as the prompts ask (app/prompts.py, SECTION_TITLES): each starts with a
// bold title and a colon ("**Title**:" or "**Title:**") on a line of its own, or as a Markdown heading. Only
// top-level lines count: a bold label in a list ("- **14. Nxe5**: ...", "1. **Tactics**: ...") belongs to its
// section, and so does a bold label that starts with a move number.
export interface CoachSection {
  title: string
  body: string
}

export interface CoachSections {
  // What comes before the first title (often nothing).
  intro: string
  sections: CoachSection[]
}

const BOLD_TITLE = /^\*\*([^*\n]+?)\*\*\s*:\s*(.*)$|^\*\*([^*\n]+?):\*\*\s*(.*)$/
const HEADING = /^#{1,4}\s+(.+?)\s*#*\s*$/

function titleOf(line: string): { title: string; rest: string } | null {
  const heading = HEADING.exec(line)
  if (heading) return { title: heading[1].replace(/\*\*/g, '').replace(/:$/, '').trim(), rest: '' }
  const bold = BOLD_TITLE.exec(line)
  if (!bold) return null
  const title = (bold[1] ?? bold[3]).trim()
  // A move ("14. Nxe5", "14... Nf6") is a label inside a section, not a section.
  if (/^\d/.test(title)) return null
  return { title, rest: (bold[2] ?? bold[4]).trim() }
}

// Splits a coach text into its sections; null when it has fewer than two (it is then shown whole), and for a
// text with a code block (the prompt-only provider shows the prompt in one).
export function splitCoachSections(text: string): CoachSections | null {
  if (text.includes('```')) return null
  const intro: string[] = []
  const sections: { title: string; lines: string[] }[] = []
  for (const line of text.split('\n')) {
    const found = titleOf(line)
    if (found) sections.push({ title: found.title, lines: found.rest ? [found.rest] : [] })
    else if (sections.length > 0) sections[sections.length - 1].lines.push(line)
    else intro.push(line)
  }
  if (sections.length < 2) return null
  return {
    intro: intro.join('\n').trim(),
    sections: sections.map(section => ({ title: section.title, body: section.lines.join('\n').trim() }))
  }
}
