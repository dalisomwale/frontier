// Express 4 doesn't notice when an async route fails outside its try block:
// the request is never answered, and Node stops the whole app for the
// unhandled error (everyone else's requests are dropped with it). This hands
// such errors to the normal error handler, so the person gets an answer.
const Layer = require("express/lib/router/layer");

Layer.prototype.handle_request = function handleRequest(req, res, next) {
  const fn = this.handle;
  if (fn.length > 3) return next(); // an error handler
  try {
    const out = fn(req, res, next);
    if (out && typeof out.catch === "function") {
      out.catch((error) => {
        if (!res.headersSent) return next(error);
        console.error(`${req.method} ${req.originalUrl.split("?")[0]} failed after answering:`, error);
        if (!res.writableEnded) res.destroy();
      });
    }
  } catch (error) {
    next(error);
  }
};
