// lib/api.js plus a memory of the last answer to every GET, so a screen that was
// already opened shows at once while useApi fetches the latest behind it.
import api from '@/lib/api';
import { accessHeaders, lock } from './accessCode';

// Every call carries the access code, if there is one. 401 = ask for it.
const withCode = request =>
  request({ headers: accessHeaders() }).catch(err => {
    if (err.status === 401) lock();
    throw err;
  });

const answers = new Map(); // path + query -> last answer
const running = new Map(); // path + query -> request on its way

function get(path, { query, peek, signal } = {}) {
  const key = `${path}?${JSON.stringify(query ?? {})}`; // undefined values drop out
  if (peek) return answers.get(key); // no request: the last answer, or undefined

  let request = running.get(key);
  if (!request) {
    // Not tied to `signal`: an answer that comes after leaving the screen is still kept.
    request = withCode(opts => api.get(path, { ...opts, query })).then(
      data => {
        if (running.get(key) === request) {
          answers.set(key, data);
          running.delete(key);
        }
        return data;
      },
      err => {
        if (running.get(key) === request) {
          answers.delete(key);
          running.delete(key);
        }
        throw err;
      },
    );
    running.set(key, request);
  }
  return request.then(data => {
    signal?.throwIfAborted();
    return data;
  });
}

// Any change can affect any screen, so forget everything, including answers
// still on their way (they may be from before the change).
const forget = () => {
  answers.clear();
  running.clear();
};
const write = method => (path, body) => {
  forget();
  return withCode(opts => api[method](path, body, opts)).finally(forget);
};

const remove = path => {
  forget();
  return withCode(opts => api.delete(path, opts)).finally(forget);
};

export default { get, post: write('post'), put: write('put'), patch: write('patch'), delete: remove };
