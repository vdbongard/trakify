export function toUrl(url: string, values: unknown[]): string {
  let urlReplaced = url;

  values.forEach((value) => {
    urlReplaced = urlReplaced.replace('%', value as string);
  });

  urlReplaced = urlReplaced.replaceAll('%', '');

  return urlReplaced;
}
