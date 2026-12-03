'use strict';

class StoreUnavailableError extends Error {
  constructor(cause) {
    super('Queue store is unavailable');
    this.name = 'StoreUnavailableError';
    this.cause = cause;
  }
}

module.exports = { StoreUnavailableError };
