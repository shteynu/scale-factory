import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRetrieval as createStub, MIN_QUOTE_LENGTH, RetrievalError } from '../retrieval-stub/retrieval.mjs';
import { NORMALIZER_VERSION, normalize, normalizeQuote } from '../retrieval-stub/normalize.mjs';

/**
 * The E9 retrieval interface of the scale factory (retrieval-corpus skill;
 * contract draft `docs/scale-factory-research-2026-11-26/adr-e9-retrieval-contract.md`).
 *
 * Every caller in this repository reaches the corpus through this module and
 * nothing else (gate: `scripts/check-boundaries.mjs`). It does three things:
 *
 * 1. Chooses the implementation. `stub` is the temporary lexical stub in
 *    `services/retrieval-stub/`; any other value is the path of a module
 *    that exports `createRetrieval({ dir })`, the owner's search. The
 *    choice comes from the caller or `SCALE_FACTORY_RETRIEVAL`.
 * 2. Holds the contract to its word on every response (`conform`): every
 *    response carries `corpus_version`; hits are ranked 1..k without gaps
 *    and their fragments carry the contract's fields; errors are typed with
 *    one of the contract's codes. A response that breaks the contract is an
 *    `unavailable` error, never passed on as if it were valid.
 * 3. Exports the parts of the contract every implementation shares: the
 *    normalizer and its version, the minimum quote length, the error codes.
 *
 * Ingestion convention for the contract tests (a project choice, not part
 * of the E9 draft): `dir` is a corpus directory laid out like `corpus/`, one
 * `<source_id>.json` with the source fields and one `<source_id>.txt` with
 * its text per source. An implementation that ingests differently supplies
 * its own loader behind `createRetrieval({ dir })`.
 *
 * What this module cannot see: whether the search is any good. That is the
 * quality set (`evals/retrieval/`), run through this interface.
 */

export { MIN_QUOTE_LENGTH, NORMALIZER_VERSION, normalize, normalizeQuote, RetrievalError };

export const ERROR_CODES = ['invalid_request', 'unknown_fragment', 'version_gone', 'corpus_version_mismatch', 'unavailable'];
export const VERIFY_REASONS = ['not_found', 'too_short', 'unknown_fragment', 'version_gone', 'ellipsis_not_allowed'];
const FRAGMENT_FIELDS = ['fragment_id', 'source_id', 'source_version', 'span', 'text', 'page_start', 'page_end', 'section_path', 'language'];

const broken = (operation, what) => new RetrievalError('unavailable', `the implementation broke the contract in ${operation}: ${what}`);

function checkFragment(operation, fragment) {
  const missing = FRAGMENT_FIELDS.filter((f) => !(f in (fragment ?? {})));
  if (missing.length) throw broken(operation, `fragment without ${missing.join(', ')}`);
  if (!/^[a-z0-9][a-z0-9-]*@[0-9a-f]{8,}:\d+-\d+$/.test(fragment.fragment_id)) throw broken(operation, `fragment id ${fragment.fragment_id}`);
}

function typed(error) {
  if (error instanceof RetrievalError && ERROR_CODES.includes(error.code)) return error;
  if (ERROR_CODES.includes(error?.code)) return Object.assign(new RetrievalError(error.code, error.message), { cause: error });
  return Object.assign(new RetrievalError('unavailable', error?.message ?? String(error)), { cause: error });
}

/** Wraps an implementation so that every response is checked against the contract. */
export function conform(impl) {
  const call = (operation, fn) => {
    try {
      return fn();
    } catch (error) {
      throw typed(error);
    }
  };
  const versioned = (operation, response) => {
    if (typeof response?.corpus_version !== 'string' || !response.corpus_version) throw broken(operation, 'response without corpus_version');
    return response;
  };
  return {
    get corpus_version() {
      return impl.corpus_version;
    },
    search(request) {
      const response = versioned('search', call('search', () => impl.search(request)));
      if (!Array.isArray(response.hits)) throw broken('search', 'hits is not a list');
      response.hits.forEach((hit, i) => {
        if (hit.rank !== i + 1) throw broken('search', `rank ${hit.rank} at position ${i + 1}`);
        checkFragment('search', hit.fragment);
        if (!Array.isArray(hit.matched_by) || hit.matched_by.length === 0) throw broken('search', 'hit without matched_by');
      });
      return response;
    },
    get(request) {
      const fragment = call('get', () => impl.get(request));
      checkFragment('get', fragment);
      return fragment;
    },
    verify_quote(request) {
      const response = call('verify_quote', () => impl.verify_quote(request));
      if (typeof response?.ok !== 'boolean') throw broken('verify_quote', 'no boolean ok');
      if (!response.ok && !VERIFY_REASONS.includes(response.reason)) throw broken('verify_quote', `reason ${response.reason}`);
      return response;
    },
    list_sources(request) {
      const response = versioned('list_sources', call('list_sources', () => impl.list_sources(request)));
      if (!Array.isArray(response.sources)) throw broken('list_sources', 'sources is not a list');
      return response;
    },
  };
}

/** Opens the stub, synchronously; for tests and code that run only on the stub. */
export function openRetrieval({ dir, ...options }) {
  return conform(createStub({ dir, ...options }));
}

/**
 * Opens the implementation named by `implementation` (or
 * `SCALE_FACTORY_RETRIEVAL`, default `stub`) on the corpus in `dir`.
 * A module that cannot be loaded is an `unavailable` error: no fallback to
 * the stub, which would be a silent substitute (orchestration, Failure is
 * visible).
 */
export async function connectRetrieval({ dir, implementation = process.env.SCALE_FACTORY_RETRIEVAL ?? 'stub', ...options }) {
  if (implementation === 'stub') return openRetrieval({ dir, ...options });
  let module;
  try {
    module = await import(pathToFileURL(path.resolve(implementation)).href);
  } catch (error) {
    throw Object.assign(new RetrievalError('unavailable', `cannot load retrieval implementation ${implementation}: ${error.message}`), { cause: error });
  }
  if (typeof module.createRetrieval !== 'function') throw new RetrievalError('unavailable', `${implementation} does not export createRetrieval`);
  return conform(await module.createRetrieval({ dir, ...options }));
}

/** The full text of the current version of a source, through `get` (any valid span resolves). */
export function sourceText(retrieval, source) {
  return retrieval.get({ fragment_id: `${source.source_id}@${source.version}:0-1`, context_chars: Number.MAX_SAFE_INTEGER }).text;
}
