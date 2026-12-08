import { useEffect, useState } from 'react'
import api from '../../services/api'

function resolvePublicLogoSrc() {
  const base = (api.defaults.baseURL || '').replace(/\/+$/, '')
  return `${base}/api/settings/public/logo`
}

export function BrandLogo({
  hasCustomLogo = false,
  className = 'h-10 w-10',
  rounded = 'rounded-xl',
  alt = 'FacultyFolio Logo',
}) {
  const [imgFailed, setImgFailed] = useState(false)

  useEffect(() => {
    setImgFailed(false)
  }, [hasCustomLogo])

  const src = hasCustomLogo && !imgFailed ? resolvePublicLogoSrc() : '/facultyfolio-logo.svg'

  return (
    <img
      src={src}
      alt={alt}
      onError={() => {
        if (src !== '/facultyfolio-logo.svg') {
          setImgFailed(true)
        }
      }}
      className={`${className} ${rounded} object-contain bg-white shadow-xs`}
    />
  )
}
