import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card'
import { Users, Plus } from 'lucide-react'

function App() {
  return (
    <main className="min-h-screen bg-background p-8 text-foreground">
      <div className="mx-auto max-w-xl space-y-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">
            CustomerHub
          </h1>

          <p className="text-muted-foreground">
            Foundation v0.1.0
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="size-5" />
              UI Component Library
            </CardTitle>

            <CardDescription>
              CustomerHub Design System
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            <Badge>Foundation Ready</Badge>

            <Input placeholder="Search customers..." />

            <div className="flex gap-2">
              <Button>
                <Plus className="size-4" />
                Add customer
              </Button>

              <Button variant="outline">
                Cancel
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </main>
  )
}

export default App