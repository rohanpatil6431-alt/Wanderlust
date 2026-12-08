// Example starter JavaScript for disabling form submissions if there are invalid fields
(() => {
  'use strict'

  // Fetch all the forms we want to apply custom Bootstrap validation styles to
  const forms = document.querySelectorAll('.needs-validation')

  // Loop over them and prevent submission
  Array.from(forms).forEach(form => {
    form.addEventListener('submit', event => {
      if (!form.checkValidity()) {
        event.preventDefault()
        event.stopPropagation()
      }

      form.classList.add('was-validated')
    }, false)
  })
})()

const listingSearchForm = document.getElementById('listing-search-form')
const listingSearchInput = document.getElementById('listing-search-input')
const listingSearchSuggestions = document.getElementById('listing-search-suggestions')

if (listingSearchForm && listingSearchInput && listingSearchSuggestions) {
  let suggestionTimeout
  let suggestionsRequest

  const hideSuggestions = () => {
    listingSearchSuggestions.hidden = true
    listingSearchSuggestions.replaceChildren()
    listingSearchInput.setAttribute('aria-expanded', 'false')
  }

  const showSuggestionMessage = (message) => {
    const status = document.createElement('p')
    status.className = 'search-suggestions-message'
    status.textContent = message
    listingSearchSuggestions.replaceChildren(status)
    listingSearchSuggestions.hidden = false
    listingSearchInput.setAttribute('aria-expanded', 'true')
  }

  const showSuggestions = (suggestions) => {
    if (!Array.isArray(suggestions) || suggestions.length === 0) {
      hideSuggestions()
      return
    }

    const options = suggestions.map((suggestion) => {
      const option = document.createElement('button')
      option.type = 'button'
      option.className = 'search-suggestion'
      option.setAttribute('role', 'option')
      option.textContent = suggestion
      option.addEventListener('click', () => {
        listingSearchInput.value = suggestion
        hideSuggestions()
        listingSearchForm.requestSubmit()
      })
      return option
    })

    listingSearchSuggestions.replaceChildren(...options)
    listingSearchSuggestions.hidden = false
    listingSearchInput.setAttribute('aria-expanded', 'true')
  }

  listingSearchInput.addEventListener('input', () => {
    window.clearTimeout(suggestionTimeout)
    if (suggestionsRequest) suggestionsRequest.abort()

    const query = listingSearchInput.value.trim()
    if (query.length < 2) {
      hideSuggestions()
      return
    }

    suggestionTimeout = window.setTimeout(async () => {
      suggestionsRequest = new AbortController()
      try {
        const response = await fetch(`/listings/search-suggestions?q=${encodeURIComponent(query)}`, {
          headers: { Accept: 'application/json' },
          signal: suggestionsRequest.signal
        })
        const result = await response.json()

        if (listingSearchInput.value.trim() !== query) return
        if (!response.ok) {
          const error = new Error(result.error || 'Suggestions are temporarily unavailable.')
          error.status = response.status
          throw error
        }
        showSuggestions(result.suggestions)
      } catch (error) {
        if (error.name === 'AbortError' || listingSearchInput.value.trim() !== query) return
        showSuggestionMessage(error.message || 'AI suggestions are temporarily unavailable.')
      }
    }, 500)
  })

  listingSearchInput.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') hideSuggestions()
  })

  listingSearchForm.addEventListener('submit', () => {
    window.clearTimeout(suggestionTimeout)
    if (suggestionsRequest) suggestionsRequest.abort()
    hideSuggestions()
  })

  document.addEventListener('click', (event) => {
    if (!listingSearchForm.parentElement.contains(event.target)) hideSuggestions()
  })
}