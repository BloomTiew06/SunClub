'use strict';
const { z } = require('zod');

const parse = (schema, data) => schema.parse(data ?? {});
const id = z.coerce.number().int().positive();
const idParam = (req, name = 'id') => parse(id, req.params[name]);

module.exports = { z, parse, id, idParam };
