# Folio — kit web livre et progression

Recréation vectorielle du concept « livre avec points en dessous », et non extraction pixel à pixel de la planche générée précédemment. Tous les SVG sont autonomes ; les lettres du mot-symbole sont des tracés, sans police à charger.

## Fichiers
- folio-logo-clair.svg / .png : signature horizontale pour fond clair.
- folio-logo-sombre.svg / .png : signature horizontale pour fond sombre.
- folio-symbole-clair.svg / .png : livre prune, fond transparent.
- folio-symbole-sombre.svg / .png : livre lavande, fond transparent.
- folio-symbole-monochrome.svg / .png : noir, fond transparent.
- folio-app-icon.svg / .png : icône carrée sur fond prune.
- folio-favicon.svg : version simplifiée pour petites tailles.
- favicon.ico : tailles 16, 32, 48 et 64 pixels.
- favicon-32x32.png : favicon PNG.
- apple-touch-icon.png : icône 180 × 180 pixels.

Les signatures PNG font 1200 × 456 pixels. Les autres PNG principaux font 512 × 512 pixels. Tous les symboles et signatures ont un fond transparent, hormis les icônes d'application et favicons.

## Palette de ce kit
Prune : #604997
Lavande : #A58BD8
Texte sombre : #211D2B
Blanc cassé : #F5F2FA

Le lavande est volontairement éclairci pour la variante sombre. Ces couleurs sont des choix graphiques approchant l'interface, pas un prélèvement exact depuis les captures.

## Intégration SvelteKit
Copier les assets utiles dans static/branding/.

```html
<link rel="icon" type="image/svg+xml" href="/branding/folio-favicon.svg" />
<link rel="icon" href="/branding/favicon.ico" sizes="any" />
<link rel="apple-touch-icon" href="/branding/apple-touch-icon.png" />
```

Dans le composant de navigation, choisir la variante claire/sombre à partir de l'état de thème existant de l'application. Exemple pour la variante claire :

```html
<img src="/branding/folio-logo-clair.svg" alt="Folio" width="132" height="50" />
```

Le suffixe clair/sombre désigne le fond d'utilisation, pas la couleur du dessin. Ne pas ajouter un fond blanc aux PNG transparents. Privilégier les SVG pour le logo de navigation.
