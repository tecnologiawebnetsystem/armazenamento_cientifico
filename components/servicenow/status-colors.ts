export function getServiceNowStatusClasses(status: string) {
  switch (status) {
    case "Concluído":
    case "Sucesso":
      return "border-success/30 bg-success/10 text-success"
    case "Falha":
    case "Falha de integração":
      return "border-destructive/25 bg-destructive/10 text-destructive"
    case "Em processamento":
    case "Processando":
      return "border-petrobras-blue/25 bg-petrobras-blue/10 text-petrobras-blue"
    case "Pendente":
    case "Aberto":
    case "Não encontrado":
      return "border-warning/35 bg-warning/20 text-warning-foreground"
    default:
      return "border-border bg-muted text-muted-foreground"
  }
}

export function getServiceNowStatusTextClass(status: string) {
  switch (status) {
    case "Concluído":
    case "Sucesso":
    case "Closed Complete":
      return "text-success"
    case "Falha":
    case "Falha de integração":
    case "Closed Incomplete":
    case "Canceled":
      return "text-destructive"
    case "Aberto":
    case "Open":
      return "text-status-open"
    case "Pendente":
    case "Pending":
      return "text-status-pending"
    case "Em processamento":
    case "Processando":
    case "Em andamento":
    case "Work in Progress":
      return "text-status-progress"
    case "Closed Skipped":
    case "Não encontrado":
      return "text-warning-foreground"
    default:
      return "text-muted-foreground"
  }
}
