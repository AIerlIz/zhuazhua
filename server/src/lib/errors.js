export class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (message, code = 'BAD_REQUEST', details) =>
  new AppError(400, code, message, details);

export const validationError = (message, details) =>
  new AppError(400, 'VALIDATION_ERROR', message, details);

export const unauthorized = (message = '请先登录') =>
  new AppError(401, 'UNAUTHORIZED', message);

export const forbidden = (message = '没有权限执行此操作') =>
  new AppError(403, 'FORBIDDEN', message);

export const notFound = (message = '记录不存在') =>
  new AppError(404, 'NOT_FOUND', message);

export const conflict = (message, code = 'CONFLICT', details) =>
  new AppError(409, code, message, details);

export const tooManyRequests = (message = '操作过于频繁，请稍后再试') =>
  new AppError(429, 'RATE_LIMITED', message);
