import { Button } from './button'

const meta = {
  title: 'CustomerHub/UI/Button',
  component: Button,
  tags: ['autodocs'],
}

export default meta

export const Primary = {
  args: {
    children: 'Primary Button',
  },
}

export const Secondary = {
  args: {
    variant: 'secondary',
    children: 'Secondary Button',
  },
}

export const Outline = {
  args: {
    variant: 'outline',
    children: 'Outline Button',
  },
}

export const Destructive = {
  args: {
    variant: 'destructive',
    children: 'Delete',
  },
}