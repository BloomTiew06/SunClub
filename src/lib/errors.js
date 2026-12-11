'use strict';

class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
    this.expose = true;
  }
}

const notFound = (msg = "This page doesn't exist or was removed.") => new AppError(404, 'NOT_FOUND', msg);
const forbidden = (msg = "Only this club's committee can do that.") => new AppError(403, 'FORBIDDEN', msg);

module.exports = { AppError, notFound, forbidden };
