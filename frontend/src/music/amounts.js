import { formatUnits } from 'ethers'

/** Preserve exact token amounts while omitting the trailing .0 on whole JUKE fees. */
export const formatJuke = (value, decimals = 18) => formatUnits(value, decimals).replace(/\.0+$/, '')
