import { waitForEmailText } from '../emails'
import { database } from './people'

export default () => waitForEmailText(database())
