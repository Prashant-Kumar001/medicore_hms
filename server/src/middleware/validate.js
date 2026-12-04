import { ApiError } from '../utils/ApiError.js';

/**
 * validate({ body, query, params }) - zod schemas.
 * Parsed (and coerced/stripped) values replace the originals.
 */
export const validate = (schemas) => (req, _res, next) => {
  try {
    for (const key of ['params', 'query', 'body']) {
      if (!schemas[key]) continue;
      const result = schemas[key].safeParse(req[key]);
      if (!result.success) {
        const details = result.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
        const first = details[0];
        return next(ApiError.badRequest(first ? `${first.field ? first.field + ': ' : ''}${first.message}` : 'Validation failed', details));
      }
      if (key === 'query') {
        // req.query may be a getter in some setups; mutate safely
        Object.keys(req.query).forEach((k) => delete req.query[k]);
        Object.assign(req.query, result.data);
      } else {
        req[key] = result.data;
      }
    }
    next();
  } catch (e) {
    next(e);
  }
};
