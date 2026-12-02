interface AvatarProps {
  username: string
  photoUrl: string | null
  large?: boolean
}

// The user's photo, or their initials when there is none.
export default function Avatar({ username, photoUrl, large = false }: AvatarProps) {
  return (
    <span className={`avatar${large ? ' large' : ''}`}>
      {photoUrl ? <img src={photoUrl} alt={`Foto de ${username}`} /> : username.slice(0, 2).toUpperCase()}
    </span>
  )
}
