const ritmColorThemes = [
  {
    container: "border-petrobras-green/25",
    header: "border-petrobras-green/20 bg-petrobras-green/10 text-petrobras-green",
    badge: "border-petrobras-green/25 bg-background/80 text-petrobras-green",
    activeTab: "border-petrobras-green bg-petrobras-green text-primary-foreground",
    inactiveTab: "border-petrobras-green/25 bg-petrobras-green/5 text-petrobras-green",
  },
  {
    container: "border-petrobras-blue/25",
    header: "border-petrobras-blue/20 bg-petrobras-blue/10 text-petrobras-blue",
    badge: "border-petrobras-blue/25 bg-background/80 text-petrobras-blue",
    activeTab: "border-petrobras-blue bg-petrobras-blue text-primary-foreground",
    inactiveTab: "border-petrobras-blue/25 bg-petrobras-blue/5 text-petrobras-blue",
  },
  {
    container: "border-petrobras-teal/25",
    header: "border-petrobras-teal/20 bg-petrobras-teal/10 text-petrobras-teal",
    badge: "border-petrobras-teal/25 bg-background/80 text-petrobras-teal",
    activeTab: "border-petrobras-teal bg-petrobras-teal text-primary-foreground",
    inactiveTab: "border-petrobras-teal/25 bg-petrobras-teal/5 text-petrobras-teal",
  },
  {
    container: "border-petrobras-yellow/35",
    header: "border-petrobras-yellow/30 bg-petrobras-yellow/15 text-warning-foreground",
    badge: "border-petrobras-yellow/35 bg-background/80 text-warning-foreground",
    activeTab: "border-petrobras-yellow bg-petrobras-yellow text-warning-foreground",
    inactiveTab: "border-petrobras-yellow/35 bg-petrobras-yellow/10 text-warning-foreground",
  },
] as const

export function getRitmColorTheme(ritmNumber: string) {
  const digits = ritmNumber.match(/\d+/)?.[0] ?? "0"
  const suffix = Number(digits.slice(-2))
  return ritmColorThemes[suffix % ritmColorThemes.length]
}
