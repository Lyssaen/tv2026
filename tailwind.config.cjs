/** @type {import('tailwindcss').Config} */
// Direction artistique « Ciné-club de nuit » : fond encre violette, trois lumières
// qui ont chacune un rôle — corail (action), turquoise (dispo / hors-ligne /
// succès), beurre (notes et raisons des recommandations) — plus un rose néon
// pour le direct, les rappels et les erreurs. Les familles Tailwind déjà
// utilisées dans le code (gray, emerald, amber, red) sont remappées sur cette
// palette, pour que tout l'écran suive sans toucher chaque composant.
module.exports = {
  content: ['./src/renderer/index.html', './src/renderer/src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Inter Variable"', 'Inter', '"Segoe UI"', 'system-ui', 'sans-serif'],
        display: ['"Bricolage Grotesque Variable"', '"Inter Variable"', 'system-ui', 'sans-serif']
      },
      colors: {
        surface: {
          DEFAULT: '#14111e',
          raised: '#1a1626',
          overlay: '#241e35',
          sunken: '#100d18'
        },
        accent: {
          DEFAULT: '#ff7a59',
          hover: '#ffa58c',
          soft: 'rgba(255,122,89,0.16)',
          // Texte posé sur un fond corail plein (contraste ≥ 7:1).
          fg: '#1b0c07'
        },
        // Gris teintés prune : texte « craie », métadonnées lilas, bordures prune.
        gray: {
          50: '#faf8fd',
          100: '#f5f2fb',
          200: '#e6e0f2',
          300: '#c9c2db',
          400: '#aaa3bf',
          500: '#8a829f',
          600: '#6e6588',
          700: '#3d3456',
          800: '#2f2843',
          900: '#1a1626',
          950: '#100d18'
        },
        // Turquoise : connexion libre, hors-ligne, succès.
        emerald: {
          50: '#effcfa',
          100: '#cbf6f0',
          200: '#98ece1',
          300: '#5fe3d2',
          400: '#3dd6c3',
          500: '#22b8a6',
          600: '#189486',
          700: '#17766c',
          800: '#155e57',
          900: '#12302f',
          950: '#08201d'
        },
        // Jaune beurre : notes, raisons des recommandations, avertissements.
        amber: {
          50: '#fffaeb',
          100: '#fff1c7',
          200: '#ffe597',
          300: '#ffd36e',
          400: '#ffc445',
          500: '#f5a623',
          600: '#d4820f',
          700: '#a8600f',
          800: '#5c4a1f',
          900: '#2f2714',
          950: '#241a05'
        },
        // Rose néon : direct, rappels, erreurs.
        red: {
          50: '#fff1f5',
          100: '#ffe0e9',
          200: '#ffc2d3',
          300: '#ff8fb0',
          400: '#ff7099',
          500: '#ff5c8a',
          600: '#e53d6f',
          700: '#c02a59',
          800: '#5a2a40',
          900: '#3a1626',
          950: '#22050e'
        }
      },
      boxShadow: {
        poster: '0 8px 24px -8px rgba(0,0,0,0.6)',
        'poster-hover': '0 16px 40px -12px rgba(0,0,0,0.7)'
      }
    }
  },
  plugins: []
}
