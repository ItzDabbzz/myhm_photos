/**
 * SEO meta tag helper.
 */

export function seo({
  title,
  description,
}: {
  title: string
  description: string
}) {
  return [
    { title },
    { name: 'description', content: description },
    { property: 'og:title', content: title },
    { property: 'og:description', content: description },
    { name: 'twitter:title', content: title },
    { name: 'twitter:description', content: description },
  ]
}
