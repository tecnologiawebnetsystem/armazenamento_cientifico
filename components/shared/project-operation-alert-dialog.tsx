"use client"

import { CircleAlertIcon } from "lucide-react"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"

export function ProjectOperationAlertDialog({
  open,
  onOpenChange,
  title,
  description,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: string
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="overflow-hidden border border-petrobras-yellow/40 p-0 shadow-xl sm:max-w-md">
        <div aria-hidden="true" className="h-1.5 bg-gradient-to-r from-petrobras-green via-petrobras-green to-petrobras-yellow" />
        <div className="flex flex-col gap-5 p-5 sm:p-6">
          <AlertDialogHeader className="gap-3">
            <AlertDialogMedia className="mb-0 rounded-xl bg-petrobras-yellow/15 text-petrobras-green">
              <CircleAlertIcon aria-hidden="true" />
            </AlertDialogMedia>
            <div className="flex flex-col gap-2">
              <AlertDialogTitle className="text-lg font-semibold">{title}</AlertDialogTitle>
              <AlertDialogDescription className="text-sm leading-6 text-foreground/75">
                {description}
              </AlertDialogDescription>
            </div>
          </AlertDialogHeader>
          <AlertDialogFooter className="-mx-5 -mb-5 border-t-petrobras-yellow/20 bg-petrobras-yellow/5 sm:-mx-6 sm:-mb-6">
            <AlertDialogCancel className="border-petrobras-green/30 text-petrobras-green hover:bg-petrobras-green/10">
              Entendi
            </AlertDialogCancel>
          </AlertDialogFooter>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  )
}
