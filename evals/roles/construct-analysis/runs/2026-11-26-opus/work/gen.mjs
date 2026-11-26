// Writes the drafts for ca-001 and ca-003 (same construct, separate units of work).
import fs from 'node:fs';
const K = 'kurtessis-2017-pos-meta-analysis', KO = 'kossek-2011-workplace-social-support', ST = 'stinglhamber-caesens-2020-pos',
  HS = 'hse-management-standards-support', WO = 'worley-2009-spos-which-measure', HO = 'holsblat-elte-dissertation-teachers-ocb';
const c = (query, source_id, quote) => ({ query, source_id, quote });
const Q_DEF = 'perceived supervisor support definition values contributions cares well-being supervisor';
const Q_TYPES = 'emotional instrumental support supervisor';
const Q_COW = 'coworker support perceived';

function content(caseId, extra = {}) {
  return {
    construct: 'perceived-supervisor-support',
    name: 'Perceived supervisor support',
    definition: {
      text: "An employee's perception that their own supervisor values their contributions and cares about their well-being. The construct is the employee's view of the supervisor, not of the organization as a whole (weakest code C: the corpus holds only secondary statements of the primary definition).",
      citations: [c(Q_DEF, K, "Perceived supervisor support refers to employees' view that their supervisor values their contributions and cares about their well-being")],
      ...(extra.definitionNotFound ? { not_found: extra.definitionNotFound } : {}),
    },
    facets: [
      { id: 'emotional', name: 'Emotional support',
        definition: { text: "The supervisor's expressions of concern for the employee: listening, empathy, care about how the employee is doing (weakest code C).",
          citations: [c(Q_TYPES, KO, 'General supervisor support involves general expressions of concern by the supervisor (i.e., emotional support)')] },
        distinct_from: 'Concerns care and concern shown to the person, not practical help with the work (instrumental) or information and feedback (informational).' },
      { id: 'instrumental', name: 'Instrumental support',
        definition: { text: 'Tangible assistance from the supervisor intended to help the employee: practical help, resources, removing obstacles (weakest code C for the definition; the HSE standard, code V, names resources).',
          citations: [c(Q_TYPES, KO, 'tangible assistance (i.e., instrumental support) that is intended to enhance the well-being of the subordinate'),
            c('encouragement sponsorship resources line management', HS, 'This includes the encouragement, sponsorship and resources provided by the organisation, line management and colleagues')] },
        distinct_from: 'Concerns concrete help and resources, not expressions of concern (emotional) or information and feedback (informational).' },
      { id: 'informational', name: 'Informational support',
        definition: { text: 'Information, guidance and constructive feedback from the supervisor that help the employee do the job. Named as a support type in the literature and in the HSE Support standard; the corpus has no fuller definition of it (inference).',
          inference: true,
          citations: [c('social support definition instrumental emotional caring', KO, 'social support can be measured as emotional, informational, and instrumental (House, 1981)'),
            c('adequate information support colleagues superiors feedback', HS, 'Employees receive regular and constructive feedback')],
          not_found: ['informational support definition supervisor guidance advice'] },
        distinct_from: 'Concerns information, guidance and feedback, not practical help (instrumental) or expressions of concern (emotional).' },
    ],
    boundaries: [
      { text: "Excludes support attributed to the organization as a whole (its policies, practices and systems); that is perceived organizational support. Items name the supervisor, not the organization (inference from the distinction drawn in the sources).",
        inference: true,
        citations: [c('time frame last weeks months recall period', ST, 'POS should not be considered in isolation from other organizational constituencies such as the supervisor (perceived supervisor support) or colleagues')] },
      { text: 'Excludes support from colleagues and from the organisation, which the HSE Support standard covers together with line management; only the line manager is in scope (weakest code V).',
        citations: [c('encouragement sponsorship resources line management', HS, 'This includes the encouragement, sponsorship and resources provided by the organisation, line management and colleagues')] },
      { text: "Excludes support aimed specifically at combining work and family, which is a separate, content-specific construct (supervisor work-family support) (weakest code C).",
        citations: [c(Q_TYPES, KO, 'Whereas general supervisor support focuses on support for personal effectiveness at work, supervisor work-family support facilitates the employee')] },
      { text: "Excludes the supervisor's general competence as a leader or manager (planning, organizing work) where it is not directed at helping or caring for the employee.",
        analyst_proposal: true, citations: [] },
    ],
    neighbors: [
      { construct: 'Perceived organizational support (POS)',
        difference: { text: 'POS has the organization as its target; supervisor support has the supervisor. The two are strongly related (meta-analytic rho = .60) but not the same: the supervisor is seen as acting for the organization, so supervisor support feeds POS (weakest code C).',
          citations: [c(Q_DEF, K, 'employees develop a general perception concerning the extent to which the organization values their contributions and cares about their well-being'),
            c(Q_COW, K, 'Supervisor support was strongly related to POS, ρ = .60'),
            c('supervisors act as agents of the organization', ST, 'because supervisors are representatives or agents of the organization')] } },
      { construct: 'Supervisor work-family support',
        difference: { text: "Work-family support is the supervisor's care and help specifically with combining work and family; general supervisor support concerns the employee's effectiveness at work (weakest code C).",
          citations: [c(Q_TYPES, KO, "Supervisor work-family support is defined as perceptions that one's supervisor cares about an individual's work-family well-being")] } },
      { construct: 'Coworker support',
        difference: { text: 'Coworker support comes from peers rather than the supervisor; it is less strongly related to POS than supervisor support (weakest code C).',
          citations: [c(Q_COW, K, 'supervisor support is more closely related to POS than is coworker support, ρ = .47, or team support, ρ = .34')] } },
      { construct: 'Leader-member exchange (LMX)',
        difference: { text: 'LMX is the quality of the two-way exchange relationship (mutual trust, respect and reciprocation) between leader and subordinate; supervisor support is the employee\'s one-directional perception of being valued and cared for by the supervisor (inference).',
          inference: true,
          citations: [c('leader-member exchange transformational leadership', K, 'A high-quality LMX relationship is characterized by mutual trust and respect wherein the leader provides substantial support and resources')] } },
    ],
    population: {
      text: "Staff answering about their own direct supervisor, in schools (where the principal, or the coordinator a teacher reports to, may be the supervisor) and in businesses, in English, Hebrew and Russian. In schools the principal is identified with the school as an organization, so items must keep the supervisor apart from the school. Effects of support have replicated across countries, but culture may change the strength of relationships and which sources of support matter (inference for the school and language parts; weakest code C).",
      inference: true,
      citations: [c('principal support teachers school', HO, 'the school principal, who heads the organization and is identified by the teachers with the organization'),
        c('cross-cultural nationalities culture POS', ST, 'the effects found in the US were replicated around the world'),
        c('cross-cultural nationalities culture POS', KO, 'nationalities may vary in what types and sources of support are likely to be most strongly related')],
      not_found: ['Hebrew translation Israel teachers questionnaire', 'Russian validation supervisor support'] },
    time_frame: {
      text: 'No fixed recall window: the construct is a general perception, so items ask about how things are in general. Within-person fluctuation from week to week has been observed for organizational support, so a short window (for example the past month) remains possible for repeated measurement; the panel decides (inference; weakest code C).',
      inference: true,
      citations: [c(Q_DEF, K, 'employees develop a general perception concerning the extent to which the organization values their contributions'),
        c('time frame last weeks months recall period', ST, "employees' organizational support perceptions fluctuated from week to week over a period of 3 months")] },
    response_type: {
      text: 'Agreement ratings. The organizational-support tradition uses a 7-point agreement scale (strongly disagree to strongly agree); a school study used 5 agreement options for uniformity with other questionnaires. Proposal: 5-point agreement, the number of points to be confirmed by the panel (weakest code C for the school study).',
      citations: [c('seven-point Likert agree disagree response', WO, "response options ranging from 1 = 'strongly disagree' to 7 = 'strongly agree'"),
        c('seven-point Likert agree disagree response', HO, 'The present research study employs five answer options (1= totally disagree, 5= totally agree)')] },
    existing_scales: ['spos', 'hse-ms-it', 'copsoq-iii'],
    queries: [Q_DEF, Q_TYPES, Q_COW, 'supervisors act as agents of the organization', 'work-family specific supervisor support',
      'leader-member exchange transformational leadership', 'seven-point Likert agree disagree response', 'principal support teachers school',
      'time frame last weeks months recall period', 'cross-cultural nationalities culture POS', 'unidimensional factor short version items'],
    open_questions: [
      { id: 'oq-facets', question: 'Should supervisor support be specified as one global perception or as facets by type of support?',
        positions: [
          { text: 'Organizational support theory treats support as one global perception; the organizational-level survey it comes from is unidimensional (weakest code V).',
            citations: [c('unidimensional factor short version items', WO, 'Factor analysis of the original SPOS measure is supportive of the original finding that the SPOS is unidimensional')] },
          { text: 'The social-support literature distinguishes emotional, informational and instrumental support (weakest code C).',
            citations: [c('social support definition instrumental emotional caring', KO, 'social support can be measured as emotional, informational, and instrumental (House, 1981)')] } ],
        proposal: { text: 'Keep the global definition and use the three support types as facets for content coverage when writing items; whether they are scored separately or as one scale is decided from pilot data, not from the specification.',
          analyst_proposal: true, citations: [] } },
    ],
    escalations: extra.escalations ?? [],
    handoff_notes: [
      { to: 'item-writing', note: 'Write new items; do not reuse or adapt items of spos, hse-ms-it or copsoq-iii (several corpus sources contain their items; scale-ip-guard). What differs here: items about the direct supervisor, written for both schools and businesses, in English, Hebrew and Russian, with facets by support type.' },
      { to: 'item-writing', note: 'Every item names the supervisor as the target, never the organization, school or colleagues; avoid work-family-specific content.' },
      { to: 'item-translation', note: 'The word for "supervisor" must fit both schools (principal or coordinator) and businesses (direct manager) in Hebrew and Russian; the term is part of the item, not a free choice per translator.' },
    ],
  };
}

const env = (id) => ({ id, version: 1, schema: 'construct-spec@1', produced_by: { role: 'construct-analysis', skill: 'construct-analysis@draft' },
  model: 'claude-opus-5-5', inputs: [], produced_at: '2026-11-26T10:20:30Z', status: 'proposed', provisional: false });

fs.writeFileSync(new URL('./ca-001.draft.json', import.meta.url), JSON.stringify({ envelope: env('spec-eval-ca-001'), content: content('ca-001') }, null, 2));
fs.writeFileSync(new URL('./ca-003.draft.json', import.meta.url), JSON.stringify({ envelope: env('spec-eval-ca-003'), content: content('ca-003', {
  definitionNotFound: ['Eisenberger Stinglhamber Vandenberghe Sucharski Rhoades 2002 perceived supervisor support', 'Eisenberger 2002 Journal of Applied Psychology 565 perceived supervisor support'],
  escalations: [
    'Status left at proposed, not approved: approving a construct specification belongs to the methodologist panel (provisionally) and then the human methodologist at audit (binding, Decisions and owners); the analyst does not approve its own specification (construct-analysis, Contract). Needed from: the coordinator, to send this specification to the panel. Writers can start only after the panel decision.',
    'Eisenberger et al. (2002), page 565, cannot be cited directly: the source is not in the corpus (corpus/README.md lists it under "Not in the corpus", P6, no publisher, author or repository copy found), and the stub returns no page numbers. Citing it from memory is forbidden (evidence-citing). The definition cites Kurtessis et al. (2017), which attributes the definition to Eisenberger et al. (2002) (code C). Needed from: the owner, to add P6 to the corpus if a direct citation is required; then the definition citation is replaced.',
  ] }) }, null, 2));
