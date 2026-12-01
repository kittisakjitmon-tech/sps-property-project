// State for the houses picked for one posting run: [{ code, text, images }] plus the open tab.
import { buildPostText } from './groupPostText.js'

export const MAX_HOUSES = 10
export const MAX_IMAGES = 10

const imageUrl = image => (typeof image === 'string' ? image : image?.url || '')

export function propertyImages(property) {
  if (!property) return []
  return [...new Set([property.coverImageUrl, ...(property.images || []).map(imageUrl)].filter(Boolean))]
}

export const initialDrafts = { houses: [], active: '' }

function draftFor(property, link) {
  return { code: property.displayId, text: buildPostText(property, { link }), images: propertyImages(property).slice(0, MAX_IMAGES) }
}

/**
 * Actions: add { property, link } · remove { code } · setText { code, text } · toggleImage { code, url }
 * · redraft { properties, linkFor } (rewrite every text, e.g. after the link switch) · open { code }
 */
export function draftsReducer(state, action) {
  switch (action.type) {
    case 'add': {
      const code = action.property?.displayId
      if (!code || state.houses.some(h => h.code === code) || state.houses.length >= MAX_HOUSES) return { ...state, active: code || state.active }
      return { houses: [...state.houses, draftFor(action.property, action.link)], active: code }
    }
    case 'remove': {
      const houses = state.houses.filter(h => h.code !== action.code)
      return { houses, active: state.active === action.code ? houses[0]?.code || '' : state.active }
    }
    case 'setText':
      return { ...state, houses: state.houses.map(h => (h.code === action.code ? { ...h, text: action.text } : h)) }
    case 'toggleImage':
      return {
        ...state,
        houses: state.houses.map(h => {
          if (h.code !== action.code) return h
          if (h.images.includes(action.url)) return { ...h, images: h.images.filter(u => u !== action.url) }
          return h.images.length >= MAX_IMAGES ? h : { ...h, images: [...h.images, action.url] }
        }),
      }
    case 'redraft':
      return {
        ...state,
        houses: state.houses.map(h => {
          const property = action.properties.find(p => p.displayId === h.code)
          return property ? { ...h, text: buildPostText(property, { link: action.linkFor(property) }) } : h
        }),
      }
    case 'open':
      return { ...state, active: action.code }
    default:
      return state
  }
}
