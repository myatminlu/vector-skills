/**
 * What the icons of the prototype are called in an app. The prototype draws stand-ins: icons-ios.js looks like SF Symbols,
 * icons-android.js has the Material Symbols themselves, rounded, weight 400.
 *
 * One line for each icon of icons.js: its name there, the SF Symbol, the Material Symbol, and the iOS the symbol needs when
 * that is newer than 16. A new icon needs its line here, a test asks for it. Compared in December 2026: the first names with
 * `sf-symbols-typescript` 2.2.0, the list behind the types of Expo, the second by their drawings with
 * `@material-symbols/svg-400` 0.51.0. Where the prototype has a filled form, the SF Symbol has one with `.fill` at its end.
 */
const LINES = `
back                chevron.backward                     arrow_back
more                ellipsis                             more_vert
share               square.and.arrow.up                  share
close               xmark                                close
search              magnifyingglass                      search
menu                line.3.horizontal                    menu
x                   xmark                                close
chevron-left        chevron.backward                     chevron_left
chevron-right       chevron.forward                      chevron_right
chevron-down        chevron.down                         keyboard_arrow_down
chevron-up          chevron.up                           keyboard_arrow_up
arrow-left          arrow.backward                       arrow_back
arrow-right         arrow.forward                        arrow_forward
arrow-up-right      arrow.up.right                       arrow_outward
plus                plus                                 add
minus               minus                                remove
check               checkmark                            check
circle              circle                               circle
circle-check        checkmark.circle                     check_circle
circle-alert        exclamationmark.circle               error
circle-help         questionmark.circle                  help
circle-x            xmark.circle                         cancel
triangle-alert      exclamationmark.triangle             warning
info                info.circle                          info
house               house                                home
user                person                               person
users               person.2                             group
settings            gearshape                            settings
bell                bell                                 notifications
heart               heart                                favorite
star                star                                 star
bookmark            bookmark                             bookmark
share-2             square.and.arrow.up                  share
trash-2             trash                                delete
pencil              pencil                               edit
copy                doc.on.doc                           content_copy
download            square.and.arrow.down                download
upload              square.and.arrow.up                  upload
image               photo                                image
camera              camera                               photo_camera
play                play                                 play_arrow
pause               pause                                pause
volume-2            speaker.wave.2                       volume_up
calendar            calendar                             calendar_today
clock               clock                                schedule
map-pin             mappin.circle                        location_on
phone               phone                                call
mail                envelope                             mail
lock                lock                                 lock
lock-open           lock.open                            lock_open
eye                 eye                                  visibility
eye-off             eye.slash                            visibility_off
log-in              arrow.right.square                   login
log-out             rectangle.portrait.and.arrow.right   logout
filter              line.3.horizontal.decrease           filter_list
sliders-horizontal  slider.horizontal.3                  tune
arrow-up-down       arrow.up.arrow.down                  swap_vert
list                list.bullet                          list
layout-grid         square.grid.2x2                      grid_view
ellipsis            ellipsis                             more_horiz
ellipsis-vertical   ellipsis                             more_vert
external-link       arrow.up.right.square                open_in_new
link                link                                 link
send                paperplane                           send
message-circle      bubble.left                          chat_bubble
shopping-cart       cart                                 shopping_cart
shopping-bag        bag                                  shopping_bag
credit-card         creditcard                           credit_card
wallet              wallet.pass                          account_balance_wallet
receipt             doc.plaintext                        receipt_long
package             shippingbox                          package_2
truck               truck.box                            local_shipping   17
tag                 tag                                  sell
percent             percent                              percent
store               storefront                           storefront       17
book-open           book                                 menu_book
graduation-cap      graduationcap                        school
video               video                                videocam
mic                 mic                                  mic
file-text           doc.text                             description
folder              folder                               folder
globe               globe                                language
languages           character.bubble                     translate
sun                 sun.max                              light_mode
moon                moon                                 dark_mode
wifi-off            wifi.slash                           wifi_off
refresh-cw          arrow.clockwise                      refresh
loader-circle       progress.indicator                   progress_activity  18
zap                 bolt                                 bolt
gift                gift                                 redeem
award               rosette                              workspace_premium
chart-column        chart.bar                            bar_chart
trending-up         chart.line.uptrend.xyaxis            trending_up
shield-check        checkmark.shield                     verified_user
qr-code             qrcode                               qr_code
printer             printer                              print
paperclip           paperclip                            attach_file
smile               face.smiling                         mood
thumbs-up           hand.thumbsup                        thumb_up
flag                flag                                 flag
headphones          headphones                           headphones
clock-arrow         clock.arrow.circlepath               update
ticket              ticket                               confirmation_number
film                film                                 movie
seat                chair                                chair
wheelchair          figure.roll                          accessible
undo                arrow.uturn.backward                 undo
`;

/** { 'map-pin': { sf: 'mappin.circle', material: 'location_on', ios: undefined }, … } */
export const ICON_NAMES = Object.fromEntries(LINES.trim().split('\n').map((line) => {
  const [name, sf, material, ios] = line.trim().split(/\s+/);
  return [name, { sf, material, ios }];
}));
