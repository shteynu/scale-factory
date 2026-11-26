# Corpus of source texts (retrieval stub)

Source texts that the E9 interface (`services/retrieval/`, the stub until the
owner's search replaces it) searches and agents cite from
(binding `Paths`). One source is `<source_id>.json` (the stub's Source fields
plus provenance) and `<source_id>.txt` (its text). The stub computes
`version` and `ingested_at` at load; `services/retrieval/corpus.test.mjs`
checks that the corpus loads.

Built 2026-11-26 for the first construct, supervisor support (dq-011,
provisional), by the rules of the kit skill `source-research`: publisher,
author, author-institution or repository copies only; no shadow libraries;
every URL in `retrieved.url_opened` was opened and its text read.

**Rights.** Open access means legally readable, not licensed for
redistribution. Only Worley 2009 (CC BY), Burr 2019 (CC BY-NC-ND 4.0) and the
HSE pages (OGL v3 per the card) carry an open licence. The others are stored
for internal retrieval while the repository stays private, provisionally
(dq-015). Sources marked `contains_scale_items: true` quote items of
published scales; those items are never reused (`scale-ip-guard`).

## Fields beyond the stub's Source

`citation`, `registry_ref` (the row in the research registry), `licence`,
`retrieved` (`url_opened`, `date`, `state: opened`, `format`), `processing`
(what was removed from the converted text), `contains_scale_items`, `notes`.

## Construct tags

From registry section 4 ("Perceived organisational support; supervisor and
leadership support"): `supervisor-support`, `perceived-organizational-support`.
From section F (frameworks): `psychosocial-risk-framework`. Narrower tags
from the registry text: `work-family-support` (P7), `school-context`
(the Hebrew/school SPOS use in `cards/spos.yaml`). Provisional, with dq-011.

## Sources in the corpus

| source_id | Registry | Access, licence | Ver. |
| --- | --- | --- | --- |
| kurtessis-2017-pos-meta-analysis | theory P4 | publisher PDF on a University of Houston page; no licence stated | C |
| kossek-2011-workplace-social-support | theory P7 | NIH author manuscript, PMC; no open licence | C |
| stinglhamber-caesens-2020-pos | free-alt P1 (1) | accepted chapter, UCLouvain DIAL, "openaccess" | C |
| qicwd-2020-pos-umbrella-summary | free-alt P1 (3) | organisation page (secondary source) | V |
| eisenberger-2010-pos-slides | free-alt P6 | slides on a University of Houston page | C |
| worley-2009-spos-which-measure | card spos | publisher, CC BY | V |
| hse-management-standards-support | theory P9 / F4 | HSE, OGL v3 | V |
| hse-management-standards-overview | theory F4 | HSE, OGL v3 | V |
| burr-2019-copsoq-iii | theory F5 | Europe PMC, CC BY-NC-ND 4.0 | C |
| holsblat-elte-dissertation-teachers-ocb | card spos (he) | ELTE site; no licence stated | C |

## Not in the corpus

Requests to the owner (paid or library; not stored here):

- P1 Eisenberger & Stinglhamber (2011), *Perceived Organizational Support*, APA book (paid).
- P2 Eisenberger, Rhoades Shanock & Wen (2020), *Annu. Rev. Organ. Psychol. Organ. Behav.* 7 (library). No author copy found; the `researcher.life` copy named in `cards/spos.yaml` is not a publisher, author or repository copy and was not used.
- P3 Rhoades & Eisenberger (2002), *JAP* 87(4) (library).
- P5 Eisenberger, Huntington, Hutchison & Sowa (1986), *JAP* 71(3) (library).
- P6 Eisenberger, Stinglhamber, Vandenberghe, Sucharski & Rhoades (2002), *JAP* 87(3), perceived supervisor support (library). The key primary source for the construct; a search on 2026-11-26 found no publisher, author or repository copy (only Studocu, not used).
- P8 Montano, Reeske, Franke & Hüffmeier (2017), *J. Organ. Behav.* 38(3) (library); the BAuA record returned 403.
- Kottke & Sharafinski (1988), perceived supervisory support measure, *Educ. Psychol. Meas.* (library); named in `cards/spos.yaml`; no free copy found.

Blocked:

- Смирнова (2015), *Акмеология* 4(56), the Russian SPOS validation
  (`cards/spos.yaml`, open access per the card): narodnoe.org returned 403
  from this network's web filter (Zscaler). Not worked around; the owner can
  fetch it from another network.

Opened and left out: Rhoades Shanock et al. (2022), a tribute editorial on
Eisenberger's work (*Group & Organization Management*), UCLouvain DIAL
https://research.dial.uclouvain.be/bitstreams/4747f519-4030-4ee7-99d9-811c402644ef/download
— biographical, little supervisor-support content.

## Findings for the cards

- `cards/spos.yaml` says the Hebrew SPOS is in appendix 4 of the Holsblat
  dissertation. In the file opened, appendix 4 is in English and the
  extracted text has no Hebrew characters; the Hebrew version was not found.

## How the texts were made

PDF: `pdftotext -enc UTF-8`; DOCX: `textutil -convert txt`; HTML: the main
content element only; JATS XML: title, abstract and body. Repeated running
headers and footers were removed as listed in each `processing` field.
