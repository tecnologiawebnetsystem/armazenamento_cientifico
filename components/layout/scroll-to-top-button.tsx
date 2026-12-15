"use client"

import { useEffect, useState } from "react"
import { ArrowUpIcon } from "lucide-react"

export function ScrollToTopButton() {
  const [isVisible, setIsVisible] = useState(false)

  useEffect(() => {
    const updateVisibility = () => setIsVisible(window.scrollY > 240)

    updateVisibility()
    window.addEventListener("scroll", updateVisibility, { passive: true })
    return () => window.removeEventListener("scroll", updateVisibility)
  }, [])

  if (!isVisible) return null

  const scrollToTop = () => {
    const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"
    window.scrollTo({ top: 0, behavior })
  }

  return (
    <button
      type="button"
      aria-label="Voltar ao topo"
      title="Voltar ao topo"
      onClick={scrollToTop}
      className="fixed right-6 bottom-6 z-50 grid size-12 place-items-center rounded-full border border-white/30 bg-petrobras-green/75 text-white shadow-lg shadow-petrobras-green/20 backdrop-blur-sm transition-all hover:-translate-y-0.5 hover:bg-petrobras-green/95 hover:shadow-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-petrobras-yellow focus-visible:ring-offset-2 motion-reduce:transition-none"
    >
      <ArrowUpIcon aria-hidden="true" className="size-5" />
    </button>
  )
}
