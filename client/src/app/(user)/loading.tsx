import React from 'react'

const loading = () => {
  return (
    // The spinner is fixed and takes no space: the box holds a screen's height,
    // so the footer doesn't start at the top and jump when the page arrives
    <div className="min-h-screen">
      <div className=" fixed left-0 top-0 bg-[#071126] w-full z-50 flex items-center justify-center h-screen">
        <div className="w-10 h-10 border-4 border-t-transparent border-second rounded-full animate-spin" />
      </div>
    </div>
  )
}

export default loading
