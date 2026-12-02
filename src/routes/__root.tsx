import { HeadContent, Outlet, Scripts, createRootRoute } from '@tanstack/react-router';
import appCss from '../styles.css?url';

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'VEYLUNE' },
    ],
    links: [{ rel: 'stylesheet', href: appCss }],
  }),
  component: RootDocument,
});

function RootDocument() {
  return (
    <html lang="en" className="h-full w-full overflow-hidden bg-[#050408]">
      <head>
        <HeadContent />
      </head>
      <body className="m-0 h-full w-full overflow-hidden bg-[#050408] p-0">
        <Outlet />
        <Scripts />
      </body>
    </html>
  );
}