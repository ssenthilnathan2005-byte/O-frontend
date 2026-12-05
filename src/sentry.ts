import * as Sentry from "@sentry/capacitor";
import * as SentryReact from "@sentry/react";

Sentry.init(
  {
    dsn: import.meta.env.VITE_SENTRY_DSN,
    environment: import.meta.env.MODE,
    beforeBreadcrumb(crumb) {
      return crumb.category === "console" ? null : crumb;
    },
    beforeSend(event) {
      delete event.user;
      if (event.request) {
        delete event.request.data;
        delete event.request.cookies;
        delete event.request.query_string;
      }
      return event;
    },
  },
  SentryReact.init,
);

if (window.location.search.includes("sentrytest")) {
  setTimeout(() => {
    throw new Error("Sentry frontend test");
  }, 1000);
}
